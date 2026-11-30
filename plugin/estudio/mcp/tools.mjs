import { SERVICES, testKey } from './services.mjs';

export const structured = (value) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  structuredContent: value,
});

export const failure = (message) => ({
  content: [{ type: 'text', text: message }],
  isError: true,
});

export const tools = [
  {
    name: 'test_key',
    description: 'Tests the key of one service and says in plain terms whether it works. The answer never contains the key.',
    inputSchema: {
      type: 'object',
      properties: {
        service: { type: 'string', enum: Object.keys(SERVICES), description: 'The service whose key is tested.' },
      },
      required: ['service'],
      additionalProperties: false,
    },
    async run(args, environment) {
      if (!Object.hasOwn(SERVICES, args.service)) {
        return failure(`Unknown service. Choose one of: ${Object.keys(SERVICES).join(', ')}.`);
      }
      return structured(await testKey(args.service, environment));
    },
  },
];
