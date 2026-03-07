import { Injectable } from '@nestjs/common';
import { COINGECKO_API_URL, OPENAI_API_URL, HYPERLIQUID_API_URL } from './constants';

@Injectable()
export class AppService {
  private readonly COINGECKO_API_KEY = process.env.COINGECKO_API_KEY;
  private readonly OPENAI_API_KEY = process.env.OPENAI_API_KEY;

  getHello(): string {
    return 'Hello World!';
  }

  /**
   * Maps CoinGecko API response to the desired JSON format
   */
  private mapCoingeckoResponse(coingeckoData: any): any {
    const marketData = coingeckoData.market_data || {};
    
    return {
      source: 'coingecko',
      token: {
        id: coingeckoData.id,
        symbol: coingeckoData.symbol?.toUpperCase(),
        name: coingeckoData.name,
        market_data: {
          current_price_usd: marketData.current_price?.usd || null,
          market_cap_usd: marketData.market_cap?.usd || null,
          total_volume_usd: marketData.total_volume?.usd || null,
          price_change_percentage_24h: marketData.price_change_percentage_24h || null,
        },
      }
    };
  }

  /**
   * Calls CoinGecko API
   */
  private async callCoingeckoApi(id: string): Promise<any> {
    // construct endpoint using the provided coin id
    const url = `${COINGECKO_API_URL}/${encodeURIComponent(id)}`;
    const response = await fetch(
      url,
      {
        method: 'GET',
        headers: {
          'x-cg-pro-api-key': this.COINGECKO_API_KEY,
        },
      },
    );
    
    if (!response.ok) {
      throw new Error(`CoinGecko API error: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * Builds a structured prompt for OpenAI analysis
   */
  private buildAnalysisPrompt(tokenData: any): string {
    const token = tokenData.token;
    const marketData = token.market_data;

    const prompt = `You are a crypto analyst.

    Token: ${token.name} (${token.symbol})

    Market Data
    current_price_usd: $${marketData.current_price_usd?.toFixed(2) || 'N/A'}
    market_cap_usd: $${marketData.market_cap_usd ? (marketData.market_cap_usd / 1e9).toFixed(2) + 'B' : 'N/A'}
    total_volume_usd: $${marketData.total_volume_usd ? (marketData.total_volume_usd / 1e6).toFixed(2) + 'M' : 'N/A'}
    price_change_percentage_24h: ${marketData.price_change_percentage_24h?.toFixed(2) || 'N/A'}%
    Provide a short insight and sentiment.
    Return JSON only in this format:
    {
      "reasoning": "...",
      "sentiment": "Bullish | Bearish | Neutral"
    }`;

    return prompt;
  }

  /**
   * Calls OpenAI API for crypto analysis
   */
  private async callOpenAiApi(prompt: string): Promise<any> {
    const response = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.7,
        max_tokens: 200,
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.statusText}`);
    }

    const data = await response.json();
    return data;
  }

  /**
   * Parses OpenAI response to extract insight and sentiment
   */
  private parseOpenAiResponse(openaiResponse: any): any {
    try {
      const content = openaiResponse.choices[0].message.content;
      // Extract JSON from the response
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      throw new Error('Could not parse JSON from OpenAI response');
    } catch (error) {
      return {
        reasoning: 'Failed to parse AI response',
        sentiment: 'Neutral',
      };
    }
  }

  async getInsight(id: string, body: any) {
    try {
      const externalData = await this.callCoingeckoApi(id);
      // Map the CoinGecko response to desired format
      const mappedResponse = this.mapCoingeckoResponse(externalData);

      // Build prompt for OpenAI analysis
      const analysisPrompt = this.buildAnalysisPrompt(mappedResponse);

      // Call OpenAI API
      const openaiResponse = await this.callOpenAiApi(analysisPrompt);

      // Parse OpenAI response
      const aiInsight = this.parseOpenAiResponse(openaiResponse);

      // Update the mapped response with AI results
      mappedResponse.insight = aiInsight;
      mappedResponse.model = {
        provider: 'openai',
        model: 'gpt-4o-mini',
      };

      return mappedResponse;
    } catch (error) {
      return {
        source: 'coingecko',
        error: error.message,
        insight: {
          reasoning: 'Failed to fetch market data or analyze',
          sentiment: 'Error',
        },
      };
    }
  }

  
  // ─── Hyperliquid helpers ────────────────────────────────────────────────────

  private async callHyperliquidApi(body: Record<string, any>): Promise<any> {
    const response = await fetch(HYPERLIQUID_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`Hyperliquid API error: ${response.status} ${response.statusText}`);
    }

    return response.json();
  }

  private async fetchUserFills(wallet: string, startMs: number, endMs: number): Promise<any[]> {
    const data = await this.callHyperliquidApi({
      type: 'userFillsByTime',
      user: wallet,
      startTime: startMs,
      endTime: endMs,
    });
    return Array.isArray(data) ? data : [];
  }

  private async fetchUserFunding(wallet: string, startMs: number, endMs: number): Promise<any[]> {
    const data = await this.callHyperliquidApi({
      type: 'userFunding',
      user: wallet,
      startTime: startMs,
      endTime: endMs,
    });
    return Array.isArray(data) ? data : [];
  }

  private async fetchClearinghouseState(wallet: string): Promise<any> {
    return this.callHyperliquidApi({ type: 'clearinghouseState', user: wallet });
  }

  // ─── Date / grouping utilities ───────────────────────────────────────────────

  private generateDateRange(start: string, end: string): string[] {
    const dates: string[] = [];
    const cursor = new Date(start + 'T00:00:00Z');
    const endDate = new Date(end + 'T00:00:00Z');
    while (cursor <= endDate) {
      dates.push(cursor.toISOString().split('T')[0]);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return dates;
  }

  private groupByDate(items: any[], timeField: string): Record<string, any[]> {
    const grouped: Record<string, any[]> = {};
    for (const item of items) {
      const date = new Date(item[timeField]).toISOString().split('T')[0];
      if (!grouped[date]) grouped[date] = [];
      grouped[date].push(item);
    }
    return grouped;
  }

  private round(value: number): number {
    return parseFloat(value.toFixed(4));
  }

  // ─── PNL calculation ─────────────────────────────────────────────────────────

  async getPnl(wallet: string, start: string, end: string): Promise<any> {
    const startMs = new Date(start + 'T00:00:00Z').getTime();
    const endMs   = new Date(end   + 'T23:59:59Z').getTime();

    const [fills, funding, state] = await Promise.all([
      this.fetchUserFills(wallet, startMs, endMs),
      this.fetchUserFunding(wallet, startMs, endMs),
      this.fetchClearinghouseState(wallet),
    ]);

    const currentAccountValue: number = parseFloat(
      state?.marginSummary?.accountValue ?? '0',
    );

    const currentUnrealizedPnl: number = (state?.assetPositions ?? []).reduce(
      (sum: number, pos: any) => sum + parseFloat(pos.position?.unrealizedPnl ?? '0'),
      0,
    );

    const today = new Date().toISOString().split('T')[0];
    const fillsByDate    = this.groupByDate(fills,   'time');
    const fundingByDate  = this.groupByDate(funding, 'time');
    const dates          = this.generateDateRange(start, end);

    // Build per-day rows (equity placeholder 0 for now)
    const daily = dates.map(date => {
      const dayFills   = fillsByDate[date]   ?? [];
      const dayFunding = fundingByDate[date] ?? [];

      const realized_pnl_usd   = this.round(dayFills.reduce((s, f) => s + parseFloat(f.closedPnl ?? '0'), 0));
      const fees_usd            = this.round(dayFills.reduce((s, f) => s + Math.abs(parseFloat(f.fee ?? '0')), 0));
      const funding_usd         = this.round(dayFunding.reduce((s, f) => s + parseFloat(f.usdc ?? '0'), 0));
      // Unrealized PnL: use current open-position value for today, 0 for historical days
      const unrealized_pnl_usd  = date === today ? this.round(currentUnrealizedPnl) : 0;
      const net_pnl_usd         = this.round(realized_pnl_usd + unrealized_pnl_usd - fees_usd + funding_usd);

      return { date, realized_pnl_usd, unrealized_pnl_usd, fees_usd, funding_usd, net_pnl_usd, equity_usd: 0 };
    });

    // Anchor equity to current account value at end of range, walk backwards
    const totalRangeNetPnl = daily.reduce((s, d) => s + d.net_pnl_usd, 0);
    let equity = this.round(currentAccountValue - totalRangeNetPnl);
    for (const day of daily) {
      equity = this.round(equity + day.net_pnl_usd);
      day.equity_usd = equity;
    }

    const summary = {
      total_realized_usd:   this.round(daily.reduce((s, d) => s + d.realized_pnl_usd,  0)),
      total_unrealized_usd: this.round(daily.reduce((s, d) => s + d.unrealized_pnl_usd, 0)),
      total_fees_usd:       this.round(daily.reduce((s, d) => s + d.fees_usd,           0)),
      total_funding_usd:    this.round(daily.reduce((s, d) => s + d.funding_usd,        0)),
      net_pnl_usd:          this.round(daily.reduce((s, d) => s + d.net_pnl_usd,        0)),
    };

    return {
      wallet,
      start,
      end,
      daily,
      summary,
      diagnostics: {
        data_source: 'hyperliquid_api',
        last_api_call: new Date().toISOString(),
        notes: 'Unrealized PnL reflects current open positions; equity anchored to current account value',
      },
    };
  }
}
