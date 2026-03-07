import { Controller, Get, Post, Param, Body, Query, BadRequestException, InternalServerErrorException, HttpCode } from '@nestjs/common';
import { isAddress } from 'ethers';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Post('api/token/:id/insight')
  @HttpCode(200)
  async createInsight(@Param('id') id: string, @Body() body: any) {
    try {
      // Validate input
      if (!id || id.trim() === '') {
        throw new BadRequestException('Token ID is required');
      }

      // Call the service
      const response = await this.appService.getInsight(id, body);

      // Check if the service returned an error
      if (response.error) {
        throw new InternalServerErrorException(response.error);
      }

      return response;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new InternalServerErrorException(error.message || 'Failed to create insight');
    }
  }

  @Get('api/hyperliquid/:wallet/pnl')
  async getPnl(
    @Param('wallet') wallet: string,
    @Query('start') start: string,
    @Query('end') end: string,
  ) {
    try {
      // Validate input
      if (!wallet || wallet.trim() === '') {
        throw new BadRequestException('Wallet address is required');
      }

      // validate using ethers helper
      if (!isAddress(wallet)) {
        throw new BadRequestException('Invalid Hyperliquid wallet address');
      }

      if (!start || !end) {
        throw new BadRequestException('Both start and end dates are required');
      }

      // Validate date format (YYYY-MM-DD)
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(start) || !dateRegex.test(end)) {
        throw new BadRequestException('Dates must be in YYYY-MM-DD format');
      }

      // Call the service
      const response = await this.appService.getPnl(wallet, start, end);
      return response;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new InternalServerErrorException(error.message || 'Failed to fetch PNL data');
    }
  }
}
