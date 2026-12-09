import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum.js';
import { z } from 'zod';
import { IS_PUBLIC, OWN_PATIENT_PARAM, ROLES } from '../auth/decorators.js';
import { ZodValidationPipe } from '../zod-validation.pipe.js';

// OpenAPI 3.1 from what the app already declares (CLAUDE.md §16): routes and methods from the
// Nest metadata, request bodies and query objects from the shared Zod schemas of each
// ZodValidationPipe, auth from @Public / @Roles / @OwnPatient. No decorators to keep in sync.
// Responses are described generically: the API views are TypeScript types, not schemas.

type Operation = Record<string, unknown>;
type Doc = { openapi: '3.1.0'; info: Record<string, string>; servers: Array<{ url: string }>; paths: Record<string, Record<string, Operation>>; components: Record<string, unknown>; security: Array<Record<string, string[]>> };

const METHODS: Partial<Record<RequestMethod, string>> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
};

const join = (...parts: string[]) =>
  `/${parts
    .flatMap((p) => p.split('/'))
    .filter(Boolean)
    .join('/')}`;

/** `:patientId` → `{patientId}`. */
const toOpenApiPath = (path: string) => path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

const schemaOf = (pipes: unknown[] | undefined) => {
  const pipe = pipes?.find((p): p is ZodValidationPipe<unknown> => p instanceof ZodValidationPipe);
  return pipe ? z.toJSONSchema(pipe.schema, { io: 'input', unrepresentable: 'any' }) : null;
};

type RouteArg = { index: number; data?: unknown; pipes?: unknown[] };

export function buildOpenApi(controllers: Array<new (...args: never[]) => unknown>, prefix: string, version: string): Doc {
  const paths: Doc['paths'] = {};
  for (const ctrl of controllers) {
    const base = (Reflect.getMetadata(PATH_METADATA, ctrl) as string | undefined) ?? '';
    const ctrlPublic = Reflect.getMetadata(IS_PUBLIC, ctrl) === true;
    const ctrlRoles = Reflect.getMetadata(ROLES, ctrl) as string[] | undefined;
    const ctrlOwn = Reflect.getMetadata(OWN_PATIENT_PARAM, ctrl) as string | undefined;
    const proto = ctrl.prototype as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(proto)) {
      const handler = proto[name];
      if (name === 'constructor' || typeof handler !== 'function') continue;
      const method = METHODS[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
      const sub = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
      if (!method || sub === undefined) continue;

      const path = toOpenApiPath(join(prefix, base, sub));
      const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, ctrl, name) ?? {}) as Record<string, RouteArg>;
      const isPublic = ctrlPublic || Reflect.getMetadata(IS_PUBLIC, handler) === true;
      const roles = (Reflect.getMetadata(ROLES, handler) as string[] | undefined) ?? ctrlRoles;
      const own = (Reflect.getMetadata(OWN_PATIENT_PARAM, handler) as string | undefined) ?? ctrlOwn;

      const parameters: unknown[] = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
      let requestBody: unknown;
      for (const [key, arg] of Object.entries(args)) {
        const type = Number(key.split(':')[0]);
        const schema = schemaOf(arg.pipes);
        if (type === RouteParamtypes.BODY) {
          requestBody = { required: true, content: { 'application/json': { schema: schema ?? {} } } };
        } else if (type === RouteParamtypes.QUERY && schema && typeof schema === 'object' && 'properties' in schema) {
          const required = new Set((schema.required as string[] | undefined) ?? []);
          for (const [q, s] of Object.entries(schema.properties as Record<string, unknown>)) {
            parameters.push({ name: q, in: 'query', required: required.has(q), schema: s });
          }
        } else if (type === RouteParamtypes.QUERY && typeof arg.data === 'string') {
          parameters.push({ name: arg.data, in: 'query', required: false, schema: { type: 'string' } });
        }
      }

      const access = isPublic ? 'public' : [roles?.length ? `roles: ${roles.join(', ')}` : 'any signed-in user', own ? `own patient (${own})` : null].filter(Boolean).join('; ');
      paths[path] ??= {};
      paths[path][method] = {
        operationId: `${ctrl.name.replace(/Controller$/, '')}.${name}`,
        tags: [ctrl.name.replace(/Controller$/, '')],
        description: `Access: ${access}.`,
        ...(isPublic ? { security: [] } : {}),
        ...(parameters.length ? { parameters } : {}),
        ...(requestBody ? { requestBody } : {}),
        responses: {
          default: { description: 'Success, or an error `{ statusCode, message, code? }`', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        },
      };
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Clinic API', version },
    servers: [{ url: '/' }],
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        Error: {
          type: 'object',
          properties: { statusCode: { type: 'integer' }, message: { type: 'string' }, code: { type: 'string', description: 'Stable machine-readable key the clients translate' } },
          required: ['statusCode', 'message'],
        },
      },
    },
    // Every operation needs a bearer token unless it says `security: []`.
    security: [{ bearer: [] }],
  };
}
