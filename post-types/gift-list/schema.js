import { createEditorialSourceTools } from '#post-types/shared/editorial/schema.js';

const tools = createEditorialSourceTools('gift-list');

export const giftListSourceSchema = tools.sourceSchema;
export const parseGiftListSource = tools.parseSource;
export const serializeGiftListSource = tools.serializeSource;
export const deriveGiftListPlainText = tools.derivePlainText;
export const createGiftListStructuredData = tools.createStructuredData;
export default tools;
