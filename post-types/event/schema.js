import { createEditorialSourceTools } from '#post-types/shared/editorial/schema.js';

const tools = createEditorialSourceTools('event');

export const eventSourceSchema = tools.sourceSchema;
export const parseEventSource = tools.parseSource;
export const serializeEventSource = tools.serializeSource;
export const deriveEventPlainText = tools.derivePlainText;
export const createEventStructuredData = tools.createStructuredData;
export default tools;
