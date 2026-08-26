import manifest from '../manifest.js';
import sourceTools from '../schema.js';
import createEditorialServerDefinition from '#post-types/shared/editorial/server/createServerDefinition.js';

export default createEditorialServerDefinition(manifest, sourceTools);
