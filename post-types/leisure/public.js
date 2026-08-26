import manifest from './manifest.js';
import { createLeisureStructuredData } from './schema.js';

export default Object.freeze({
	manifest,
	public: Object.freeze({
		structuredData: createLeisureStructuredData,
	}),
});
