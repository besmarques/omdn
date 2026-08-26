import manifest from './manifest.js';
import { createEventStructuredData } from './schema.js';

export default Object.freeze({
	manifest,
	public: Object.freeze({
		structuredData: createEventStructuredData,
	}),
});
