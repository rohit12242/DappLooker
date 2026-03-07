# DappLooker

A NestJS backend service that provides crypto token insights and Hyperliquid wallet PnL analytics.

---

## Prerequisites

- Node.js >= 18
- Yarn
- A [CoinGecko  API key](https://www.coingecko.com/en/api)
- An [OpenAI API key](https://platform.openai.com/api-keys)

---

## Setup

### 1. Install dependencies

```bash
yarn install
```

### 2. Configure environment variables

Copy the example env file and fill in your API keys:

```bash
cp .env.example .env
```

Open `.env` and add your keys:

```
COINGECKO_API_KEY=your_coingecko_api_key_here
OPENAI_API_KEY=your_openai_api_key_here
```

### 3. Run the app

```bash
# development
yarn start

# watch mode (auto-restarts on file change)
yarn start:dev

# production
yarn start:prod
```

The server starts at `http://localhost:3000`.

---

## API Endpoints

### POST `/api/token/:id/insight`

Fetches real-time market data for a token and returns an AI-generated insight and sentiment.

**Path param:** `id` — CoinGecko token ID (e.g. `bitcoin`, `ethereum`, `solana`)

**Example:**
```bash
curl -X POST http://localhost:3000/api/token/bitcoin/insight \
  -H "Content-Type: application/json" \
  -d '{}'
```

**Response:**
```json
{
  "source": "coingecko",
  "token": {
    "id": "bitcoin",
    "symbol": "BTC",
    "name": "Bitcoin",
    "market_data": {
      "current_price_usd": 95000,
      "market_cap_usd": 1880000000000,
      "total_volume_usd": 45000000000,
      "price_change_percentage_24h": 2.5
    }
  },
  "insight": {
    "reasoning": "Strong buying pressure with high volume...",
    "sentiment": "Bullish"
  },
  "model": {
    "provider": "openai",
    "model": "gpt-4o-mini"
  }
}
```

---

### GET `/api/hyperliquid/:wallet/pnl?start=YYYY-MM-DD&end=YYYY-MM-DD`

Returns daily realized PnL, unrealized PnL, fees, funding, and net PnL for a Hyperliquid wallet over a date range.

**Path param:** `wallet` —  wallet address
**Query params:** `start`, `end` — date range in `YYYY-MM-DD` format

**Example:**
```bash
curl "http://localhost:3000/api/hyperliquid/0xaf2825f73a90cf08baf2577818826b79e3faca9b/pnl?start=2026-02-28&end=2026-03-07"
```

**Response:**
```json
{
  "wallet": "0xaf2825f73a90cf08baf2577818826b79e3faca9b",
  "start": "2026-02-28",
  "end": "2026-03-07",
  "daily": [
    {
      "date": "2026-02-28",
      "realized_pnl_usd": 120.5,
      "unrealized_pnl_usd": 0,
      "fees_usd": 2.1,
      "funding_usd": -0.5,
      "net_pnl_usd": 117.9,
      "equity_usd": 10117.9
    }
  ],
  "summary": {
    "total_realized_usd": 120.5,
    "total_unrealized_usd": 0,
    "total_fees_usd": 2.1,
    "total_funding_usd": -0.5,
    "net_pnl_usd": 117.9
  },
  "diagnostics": {
    "data_source": "hyperliquid_api",
    "last_api_call": "2026-03-07T12:00:00.000Z",
    "notes": "Unrealized PnL reflects current open positions; equity anchored to current account value"
  }
}
```

---

## Testing with Postman

A ready-to-use Postman collection is included in the `postman/` folder.

### Import steps

1. Open Postman
2. Click **Import** (top left)
3. Select `postman/DappLooker.postman_collection.json`
4. The collection loads with both requests pre-configured

The collection uses a `{{baseUrl}}` variable set to `http://localhost:3000` — no extra configuration needed.

---

## Running with Docker

Make sure your `.env` file is set up first (see [Setup](#setup)), then:

```bash
# build and start
docker compose up --build

# run in background
docker compose up --build -d

# stop
docker compose down
```

The app will be available at `http://localhost:3000`.

---

## Running Tests

```bash
# run all unit tests
yarn test

# watch mode
yarn test:watch

# with coverage report
yarn test:cov
```

> **Note:** Tests require Node.js 25+. The `NODE_OPTIONS=--no-experimental-webstorage` flag is already baked into the test scripts.

---

## Project Structure

```
src/
  app.module.ts          # root module
  app.controller.ts      # route handlers & input validation
  app.service.ts         # business logic & external API calls
  constants.ts           # API base URLs
  main.ts                # app entry point
postman/
  DappLooker.postman_collection.json
.env.example             # environment variable template
```
