import manifest from './manifest.js';
import { createTravelStructuredData } from './schema.js';

export default Object.freeze({
	manifest,
	public: Object.freeze({
		structuredData: createTravelStructuredData,
	}),
});
