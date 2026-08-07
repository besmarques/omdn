import createNotificationController from './notificationController.js';
import createNotificationRoutes from './notificationRoutes.js';

export default function createNotificationModule(service) {
	return createNotificationRoutes(createNotificationController(service));
}
