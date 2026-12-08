import { describe, it, expect } from 'vitest';
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

describe('OpenAPI Specification Contract', () => {
  const openapiPath = path.resolve(__dirname, '../../../docs/api/openapi.yaml');
  const spec = yaml.load(fs.readFileSync(openapiPath, 'utf8'));

  it('parses valid OpenAPI 3.1.0 with expected tags, paths, and security schemes', () => {
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info?.title).toBe('ResQNet API');
    const paths = Object.keys(spec.paths || {});
    expect(paths.length).toBeGreaterThanOrEqual(42);
    const expected = [
      '/health/live',
      '/health/ready',
      '/auth/register',
      '/auth/login',
      '/auth/refresh',
      '/auth/logout',
      '/auth/logout-all',
      '/auth/me',
      '/auth/sessions',
      '/auth/sessions/{sid}',
      '/incidents',
      '/incidents/summary',
      '/incidents/{id}',
      '/incidents/{id}/transitions',
      '/incidents/{id}/claim',
      '/incidents/{id}/assignment',
      '/incidents/{id}/votes/me',
      '/incidents/{id}/authority-decisions',
      '/incidents/{id}/severity-override',
      '/incidents/{id}/category-override',
      '/incidents/{id}/duplicate-candidates',
      '/incidents/{id}/duplicate-suggestion/dismiss',
      '/incidents/{id}/merge',
      '/incidents/{id}/unmerge',
      '/teams',
      '/facilities/public',
      '/facilities',
      '/facilities/mine',
      '/facilities/{id}',
      '/facilities/{id}/occupancy',
      '/me/verification-document',
      '/verification/submissions',
      '/verification/submissions/{userId}',
      '/verification/submissions/{userId}/document',
      '/verification/submissions/{userId}/decision',
      '/uploads',
      '/files/{fileId}',
      '/alerts/active',
      '/alerts',
      '/alerts/{id}/dismiss',
      '/ai/classify',
      '/assistant/messages',
    ];
    for (const p of expected) expect(paths).toContain(p);
  });

  it('compiles component schemas with Ajv and rejects malformed Incident/CreateIncident payloads', () => {
    const ajv = new Ajv({ strict: false, allErrors: true });
    addFormats(ajv);
    const schemas = spec.components?.schemas || {};
    expect(Object.keys(schemas).length).toBeGreaterThan(5);
    for (const [name, schema] of Object.entries(schemas)) {
      if (!schema || typeof schema !== 'object') continue;
      // Add component schemas so $ref resolves
      ajv.addSchema(schema, `#/components/schemas/${name}`);
    }
    if (schemas.CreateIncidentRequest) {
      const validate = ajv.getSchema('#/components/schemas/CreateIncidentRequest') || ajv.compile(schemas.CreateIncidentRequest);
      expect(validate({})).toBe(false);
    }
    if (schemas.LoginRequest) {
      const validateLogin = ajv.getSchema('#/components/schemas/LoginRequest') || ajv.compile(schemas.LoginRequest);
      expect(validateLogin({ email: 'not-an-email' })).toBe(false);
    }
  });
});
