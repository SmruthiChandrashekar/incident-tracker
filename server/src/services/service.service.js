import mongoose from 'mongoose';
import { NAME_COLLATION, Service } from '../models/Service.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

// Business rules for services (the "Payments API" kind).

// Which owner fields to include when a service is returned.
const OWNER_FIELDS = 'name email';

function serviceNotFound() {
  return new AppError(404, 'NOT_FOUND', 'Service not found');
}

// The owner must be a real person (not the System Monitor).
async function checkOwnerExists(ownerId) {
  const owner = await User.exists({ _id: ownerId, isSystem: false });
  if (!owner) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { path: 'owner', message: 'User not found' },
    ]);
  }
}

// Names are unique, ignoring upper/lower case. exceptId lets a service keep its own name on edit.
async function checkNameIsFree(name, exceptId) {
  const filter = exceptId ? { name, _id: { $ne: exceptId } } : { name };
  const taken = await Service.exists(filter).collation(NAME_COLLATION);
  if (taken) {
    throw new AppError(409, 'CONFLICT', 'A service with this name already exists', [
      { path: 'name', message: 'Already exists' },
    ]);
  }
}

// Unresolved incidents for a service. Incidents arrive in phase 4; until then this reads
// the collection directly (it is simply empty). Phase 4 switches it to the Incident model.
async function countUnresolvedIncidents(serviceId) {
  return mongoose.connection.collection('incidents').countDocuments({
    service: new mongoose.Types.ObjectId(serviceId),
    status: { $ne: 'resolved' },
  });
}

export async function listServices() {
  return Service.find().collation(NAME_COLLATION).sort({ name: 1 }).populate('owner', OWNER_FIELDS);
}

export async function getService(id) {
  const service = await Service.findById(id).populate('owner', OWNER_FIELDS);
  if (!service) throw serviceNotFound();
  return service;
}

export async function createService({ name, description, owner, healthCheckUrl }) {
  await checkOwnerExists(owner);
  await checkNameIsFree(name);

  const service = await Service.create({
    name,
    description,
    owner,
    // An empty string from the form means "no health check".
    healthCheckUrl: healthCheckUrl || undefined,
  });
  return service.populate('owner', OWNER_FIELDS);
}

export async function updateService(id, changes) {
  const service = await Service.findById(id);
  if (!service) throw serviceNotFound();

  if (changes.owner) await checkOwnerExists(changes.owner);
  if (changes.name) await checkNameIsFree(changes.name, id);

  if (changes.name !== undefined) service.name = changes.name;
  if (changes.description !== undefined) service.description = changes.description;
  if (changes.owner !== undefined) service.owner = changes.owner;

  if (changes.healthCheckUrl !== undefined) {
    const newUrl = changes.healthCheckUrl || undefined;
    if (newUrl !== service.healthCheckUrl) {
      service.healthCheckUrl = newUrl;
      // The old health results were about the old address, so start fresh.
      service.health = {};
    }
  }

  await service.save();
  return service.populate('owner', OWNER_FIELDS);
}

export async function deleteService(id) {
  const service = await Service.findById(id);
  if (!service) throw serviceNotFound();

  const unresolved = await countUnresolvedIncidents(id);
  if (unresolved > 0) {
    throw new AppError(
      409,
      'CONFLICT',
      `This service has ${unresolved} unresolved incident(s). Resolve them before deleting it.`,
    );
  }

  await service.deleteOne();
}
