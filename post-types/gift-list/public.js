import manifest from './manifest.js';
import { createGiftListStructuredData } from './schema.js';

export default Object.freeze({
	manifest,
	public: Object.freeze({
		structuredData: createGiftListStructuredData,
	}),
});
