import { createEditorialSourceTools } from '#post-types/shared/editorial/schema.js';

const tools = createEditorialSourceTools('leisure');

export const leisureSourceSchema = tools.sourceSchema;
export const parseLeisureSource = tools.parseSource;
export const serializeLeisureSource = tools.serializeSource;
export const deriveLeisurePlainText = tools.derivePlainText;
export const createLeisureStructuredData = tools.createStructuredData;
export default tools;
