const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Lower-case canonical UUIDs only: Postgres compares uuids without case, the memory store does not. */
export const isUuid = (s: string) => uuid.test(s);
