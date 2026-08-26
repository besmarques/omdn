import fs from 'node:fs/promises';
import path from 'node:path';

import mysql from 'mysql2/promise';

import enabledPostTypes from '../../post-types.config.js';
import createPostTypeRegistryRepository from '../../server/modules/content/postTypes/postTypeRegistryRepository.js';
import createPostTypeRegistryService from '../../server/modules/content/postTypes/postTypeRegistryService.js';

function requiredEnvironmentValue(name) {
	const value = process.env[name]?.trim();
	if (!value) throw new Error(`${name} is required`);
	return value;
}

async function sqlFiles(directory) {
	try {
		return (await fs.readdir(directory)).filter((file) => /^\d+_[a-z0-9_]+\.sql$/u.test(file)).sort();
	} catch (error) {
		if (error.code === 'ENOENT') return [];
		throw error;
	}
}

async function applySeeds(connection, directory, label) {
	for (const file of await sqlFiles(directory)) {
		const sql = await fs.readFile(new URL(file, directory), 'utf8');
		await connection.query(sql);
		console.log(`Applied ${label} seed: ${path.basename(file)}`);
	}
}

const pool = mysql.createPool({
	host: requiredEnvironmentValue('DB_HOST'),
	port: Number(process.env.DB_PORT ?? 3306),
	user: requiredEnvironmentValue('DB_USER'),
	password: process.env.DB_PASSWORD ?? '',
	database: requiredEnvironmentValue('DB_NAME'),
	multipleStatements: true,
	connectionLimit: 1,
});

try {
	const coreSeedsDirectory = new URL('../../server/database/seeds/', import.meta.url);
	const connection = await pool.getConnection();
	try {
		await applySeeds(connection, coreSeedsDirectory, 'core');
	} finally {
		connection.release();
	}

	// Register enabled post types before their optional seeds run. This lets a
	// brand-new post type seed posts without needing a core migration just to
	// create its content_types row.
	await createPostTypeRegistryService(createPostTypeRegistryRepository(pool)).sync();

	for (const postType of enabledPostTypes) {
		const directory = new URL(`../../post-types/${postType.id}/database/`, import.meta.url);
		const postTypeConnection = await pool.getConnection();
		try {
			await applySeeds(postTypeConnection, directory, postType.id);
		} finally {
			postTypeConnection.release();
		}
	}
} finally {
	await pool.end();
}
