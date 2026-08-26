import enabledPostTypes from '../../../../post-types.config.js';

export default function createPostTypeRegistryService(repository) {
	return Object.freeze({
		sync() {
			return repository.sync(enabledPostTypes);
		},
	});
}
