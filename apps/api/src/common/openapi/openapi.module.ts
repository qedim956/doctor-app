import { Controller, Get, Injectable, Module, NotFoundException } from '@nestjs/common';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';
import { API_PREFIX } from '@clinic/domain';
import { Public } from '../auth/decorators.js';
import { buildOpenApi } from './openapi.js';

@Injectable()
export class OpenApiService {
  private doc: ReturnType<typeof buildOpenApi> | null = null;
  constructor(private readonly discovery: DiscoveryService) {}

  get() {
    this.doc ??= buildOpenApi(
      this.discovery
        .getControllers()
        .map((w) => w.metatype)
        .filter((m): m is new (...args: never[]) => unknown => typeof m === 'function' && m !== OpenApiController),
      API_PREFIX,
      process.env.npm_package_version ?? '0.0.0',
    );
    return this.doc;
  }
}

/** GET /api/v1/openapi.json. Development only: in production the route answers 404. */
@Controller()
export class OpenApiController {
  constructor(private readonly openapi: OpenApiService) {}

  @Get('openapi.json')
  @Public()
  json() {
    // Framework 404 here on purpose: no domain meaning, and no API map outside development.
    if (process.env.NODE_ENV === 'production') throw new NotFoundException();
    return this.openapi.get();
  }
}

@Module({ imports: [DiscoveryModule], controllers: [OpenApiController], providers: [OpenApiService] })
export class OpenApiModule {}
