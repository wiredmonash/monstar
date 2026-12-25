import type { Express } from 'express';
import request from 'supertest';

/**
 * CONTRIBUTING.md documents DEVELOPMENT=false as production mode, and
 * integration.setup.ts runs the app with DEVELOPMENT=true.
 */
describe('DEVELOPMENT=false', () => {
  beforeEach(() => vi.stubEnv('DEVELOPMENT', 'false'));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const logErrorOfMissingUnit = async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await request(global.app).get('/api/v2/units/zzz9999').expect(404);
    return log.mock.calls.flat().join('\n');
  };

  it('logs errors without their stack trace', async () => {
    expect(await logErrorOfMissingUnit()).not.toContain('    at ');

    vi.stubEnv('DEVELOPMENT', 'true');
    expect(await logErrorOfMissingUnit()).toContain('    at ');
  });

  it('does not serve the API docs', async () => {
    const { setupSwagger } =
      await vi.importActual<typeof import('@docs/swagger')>('@docs/swagger');
    const use = vi.fn();

    await setupSwagger({ use } as unknown as Express);

    expect(use).not.toHaveBeenCalled();
  });
});
