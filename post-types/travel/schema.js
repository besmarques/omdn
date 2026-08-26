import { createEditorialSourceTools } from '#post-types/shared/editorial/schema.js';

const tools = createEditorialSourceTools('travel');

export const travelSourceSchema = tools.sourceSchema;
export const parseTravelSource = tools.parseSource;
export const serializeTravelSource = tools.serializeSource;
export const deriveTravelPlainText = tools.derivePlainText;
export const createTravelStructuredData = tools.createStructuredData;
export default tools;
