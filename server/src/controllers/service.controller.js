import * as serviceService from '../services/service.service.js';

// req.body and req.params have already been checked by validate().

export async function list(req, res) {
  const services = await serviceService.listServices();
  res.json({ items: services });
}

export async function getOne(req, res) {
  const service = await serviceService.getService(req.params.id);
  res.json(service);
}

export async function create(req, res) {
  const service = await serviceService.createService(req.body);
  res.status(201).json(service);
}

export async function update(req, res) {
  const service = await serviceService.updateService(req.params.id, req.body);
  res.json(service);
}

export async function remove(req, res) {
  await serviceService.deleteService(req.params.id);
  // 204 = success, nothing to send back.
  res.status(204).end();
}
