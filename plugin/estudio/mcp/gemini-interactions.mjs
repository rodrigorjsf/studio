export const INTERACTIONS_PATH = '/v1beta/interactions';
export const API_REVISION = '2026-05-20';

export const lastOutputBlock = (answer, type) => (answer?.steps ?? [])
  .filter((step) => step?.type === 'model_output')
  .flatMap((step) => step.content ?? [])
  .filter((block) => block?.type === type)
  .at(-1);
