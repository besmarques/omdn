import express from 'express';

export default function createNotificationRoutes(controller) {
	const router = express.Router();

	router.get('/', controller.list);
	router.post('/read-all', controller.markAllRead);
	router.patch('/:id', controller.mark);

	return router;
}
