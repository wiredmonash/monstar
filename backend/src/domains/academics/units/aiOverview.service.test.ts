import { AiOverviewService, Unit } from '@domains/academics/units';

/**
 * Runs the real Gemini SDK with fetch stubbed, so the assertions cover the
 * request that would leave the server. Nothing reaches Google.
 */
describe(AiOverviewService.name, () => {
  const answerWith = (candidate: object) => {
    const fetchStub = vi.fn(async (_url: unknown, _init?: RequestInit) =>
      Response.json({ candidates: [candidate] })
    );
    vi.stubGlobal('fetch', fetchStub);
    return fetchStub;
  };

  beforeEach(() => vi.stubEnv('GEMINI_API_KEY', 'test'));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sends the output cap and saves the summary', async () => {
    const fetchStub = answerWith({
      content: { parts: [{ text: 'Students report a solid unit.' }] },
      finishReason: 'STOP',
    });
    const unit = (await Unit.findOne({ unitCode: 'fit2095' }))!;

    const result = await AiOverviewService.generateOverviewForUnit(unit, {
      force: true,
    });

    expect(result.status).toBe('updated');
    const body = JSON.parse(fetchStub.mock.calls[0][1]!.body as string);
    expect(body.generationConfig).toEqual({ maxOutputTokens: 8192 });
    const saved = await Unit.findOne({ unitCode: 'fit2095' });
    expect(saved!.aiOverview!.summary).toBe('Students report a solid unit.');
  });

  it('keeps the old overview when the answer is cut off at the cap', async () => {
    answerWith({
      content: { parts: [{ text: 'Students report a' }] },
      finishReason: 'MAX_TOKENS',
    });
    const unit = (await Unit.findOne({ unitCode: 'fit2095' }))!;
    const before = unit.aiOverview!.summary;

    const result = await AiOverviewService.generateOverviewForUnit(unit, {
      force: true,
    });

    expect(result).toEqual({ status: 'error', reason: 'truncated' });
    const saved = await Unit.findOne({ unitCode: 'fit2095' });
    expect(saved!.aiOverview!.summary).toBe(before);
  });
});
