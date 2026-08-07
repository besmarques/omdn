import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export default function createLocalMediaStorage(root) {
	const resolvedRoot = path.resolve(root);

	function resolveKey(key) {
		const resolved = path.resolve(root, key);

		if (!resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
			throw new RangeError('Invalid media storage key');
		}

		return resolved;
	}

	async function ensureParent(key) {
		const filename = resolveKey(key);
		await mkdir(path.dirname(filename), { recursive: true });
		return filename;
	}

	async function removeEmptyParents(start) {
		let current = start;

		while (current !== resolvedRoot && current.startsWith(`${resolvedRoot}${path.sep}`)) {
			try {
				await rmdir(current);
			} catch (error) {
				if (error?.code === 'ENOENT') {
					current = path.dirname(current);
					continue;
				}

				if (error?.code === 'ENOTEMPTY' || error?.code === 'EEXIST') {
					break;
				}

				throw error;
			}

			current = path.dirname(current);
		}
	}

	return {
		async delete(key) {
			await rm(resolveKey(key), { force: true });
		},

		async deletePrefix(prefix) {
			const directory = resolveKey(prefix);
			await rm(directory, { force: true, recursive: true });
			await removeEmptyParents(path.dirname(directory));
		},

		read(key) {
			return readFile(resolveKey(key));
		},

		async replace(key, data) {
			const filename = await ensureParent(key);
			await writeFile(filename, data);
		},

		async write(key, data) {
			const filename = await ensureParent(key);
			await writeFile(filename, data, { flag: 'wx' });
		},
	};
}
