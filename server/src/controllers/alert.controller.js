import * as alertService from '../services/alert.service.js';

// The body was checked by validate(); the key by requireAlertKey.

export async function receive(req, res) {
  const { status, body } = await alertService.handleAlert(req.body);
  res.status(status).json(body);
}

export async function receiveUptimeKuma(req, res) {
  const { status, body } = await alertService.handleUptimeKuma(req.body);
  res.status(status).json(body);
}
