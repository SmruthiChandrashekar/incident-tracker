import * as incidentService from '../services/incident.service.js';

// Inputs have already been checked by validate(); req.user comes from requireAuth.

export async function list(req, res) {
  const result = await incidentService.listIncidents(req.validatedQuery, req.user);
  res.json(result);
}

export async function getOne(req, res) {
  const incident = await incidentService.getIncident(req.params.id);
  res.json(incident);
}

export async function create(req, res) {
  const incident = await incidentService.createIncident(req.body, req.user);
  res.status(201).json(incident);
}

export async function update(req, res) {
  const incident = await incidentService.updateIncident(req.params.id, req.body, req.user);
  res.json(incident);
}

export async function changeStatus(req, res) {
  const incident = await incidentService.changeStatus(req.params.id, req.body, req.user);
  res.json(incident);
}

export async function addNote(req, res) {
  const incident = await incidentService.addNote(req.params.id, req.body.message, req.user);
  res.json(incident);
}
