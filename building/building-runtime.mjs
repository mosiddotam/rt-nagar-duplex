export const BUILDING_LEVELS = Object.freeze([
  {id: "G", z: -12, name: "Ground floor"},
  {id: "1", z: -9, name: "Floor 1"},
  {id: "2", z: -6, name: "Floor 2"},
  {id: "3", z: -3, name: "Floor 3"},
  {id: "4", z: 0, name: "Floor 4"},
  {id: "5", z: 3, name: "Floor 5"},
].map(Object.freeze));

export function buildingLevelAt(z) {
  if (!Number.isFinite(z)) throw Error("Building height must be finite");
  return BUILDING_LEVELS.reduce((nearest, level) =>
    Math.abs(z - level.z) < Math.abs(z - nearest.z) ? level : nearest);
}

export function createBuildingZones() {
  const zones = new Map();
  return {
    add(id, zone) {
      if (!id || zones.has(id) || typeof zone?.inside !== "function")
        throw Error("A building zone needs a unique ID and inside(point)");
      zones.set(id, zone);
      return () => zones.delete(id);
    },
    owner(point) {
      return [...zones.values()].find(zone => zone.inside(point)) || null;
    },
    first(method, ...args) {
      for (const zone of zones.values()) {
        if (typeof zone[method] !== "function") continue;
        const result = zone[method](...args);
        if (result !== undefined && result !== null) return result;
      }
      return undefined;
    },
    each(method, ...args) {
      return [...zones.values()].filter(zone => typeof zone[method] === "function")
        .map(zone => zone[method](...args));
    },
    handled(method, ...args) {
      for (const zone of zones.values()) {
        if (typeof zone[method] !== "function") continue;
        const result = zone[method](...args);
        if (result && typeof result.then === "function")
          throw Error("Per-frame zone handlers must be synchronous: " + method);
        if (result) return true;
      }
      return false;
    },
    blocked(point, radius) {
      return [...zones.values()].some(zone => zone.blocks?.(point, radius));
    },
    surface(point) {
      return this.owner(point)?.surface?.(point) || null;
    },
    candidate() {
      for (const zone of zones.values()) {
        const result = zone.candidate?.();
        if (result !== undefined) return result;
      }
      return undefined;
    },
    get places() {
      return [...zones.values()].flatMap(zone => zone.places || []);
    },
    get solids() {
      return [...zones.entries()].flatMap(([id, zone]) => {
        const solids = typeof zone.solids === "function" ? zone.solids() : zone.solids;
        if (solids == null) return [];
        if (!Array.isArray(solids)) throw Error("Zone solids must be an array: " + id);
        return solids;
      });
    },
    get colliders() {
      return [...zones.values()].flatMap(zone => zone.colliders || []);
    },
  };
}

// A pending floor may finish after the visitor has left it. It must be released,
// not installed; keep the old floor until its replacement is ready. Loading also
// warms GPU resources; activation is an atomic, synchronous scene swap.
export function createFloorStreaming({load, activate, dispose, maxBytes = 200_000_000, onBudgetExceeded}) {
  if (![load, activate, dispose].every(fn => typeof fn === "function") ||
      !Number.isFinite(maxBytes) || maxBytes <= 0 ||
      onBudgetExceeded !== undefined && typeof onBudgetExceeded !== "function")
    throw Error("Floor streaming requires loaders, activation, disposal and a positive budget");
  const entries = new Map();
  let wanted = new Set(), visitWanted = new Set(), active = null, revision = 0, closed = false;
  function drop(id, entry) {
    if (entries.get(id) !== entry) return;
    entries.delete(id);
    if (entry.asset) dispose(id, entry.asset);
  }
  function releaseWhere(predicate) {
    const errors = [];
    for (const [id, entry] of entries) if (entry.asset && predicate(id)) {
      try { drop(id, entry); } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, "Floor resource release failed");
  }
  function prune() {
    releaseWhere(id => !wanted.has(id) && id !== active);
  }
  function get(id) {
    const existing = entries.get(id);
    if (existing) return existing.promise;
    const entry = {asset: null, promise: null};
    entries.set(id, entry);
    entry.promise = Promise.resolve().then(() => load(id)).then(asset => {
      if (!asset || !Number.isFinite(asset.bytes) || asset.bytes < 0) {
        if (asset) dispose(id, asset);
        throw Error("Floor " + id + " did not report its resident bytes");
      }
      entry.asset = asset;
      if (closed || !wanted.has(id)) {
        drop(id, entry);
        return null;
      }
      const bytes = [...entries.values()].reduce((sum, value) => sum + (value.asset?.bytes || 0), 0);
      if (bytes > maxBytes) {
        const accepted = onBudgetExceeded?.({id, asset, bytes, maxBytes});
        if (accepted && typeof accepted.then === "function")
          throw Error("Resident budget acceptance must be synchronous");
        if (accepted !== true) {
          drop(id, entry);
          throw Error("Resident floor budget exceeded: " + bytes + " bytes");
        }
      }
      return asset;
    }).catch(error => {
      drop(id, entry);
      throw error;
    });
    return entry.promise;
  }
  return {
    async visit(id, visible = []) {
      if (closed) throw Error("Floor streaming is closed");
      if (!BUILDING_LEVELS.some(level => level.id === id)) throw Error("Unknown building floor " + id);
      const requested = [...new Set([id, ...visible])];
      for (const key of requested)
        if (!BUILDING_LEVELS.some(level => level.id === key)) throw Error("Unknown visible floor " + key);
      const turn = ++revision;
      visitWanted = new Set(requested);
      wanted = new Set(visitWanted);
      prune();
      const requests = requested.map(key => get(key));
      const assets = await Promise.all(requests);
      if (closed || turn !== revision) return false;
      const asset = assets[requested.indexOf(id)];
      if (!asset) throw Error("Active floor was released before activation: " + id);
      const result = activate(id, asset);
      if (result && typeof result.then === "function")
        throw Error("Floor activation must be synchronous; prepare resources in load()");
      if (closed || turn !== revision) return false;
      active = id;
      prune();
      return true;
    },
    async prefetch(id) {
      if (closed) throw Error("Floor streaming is closed");
      if (!BUILDING_LEVELS.some(level => level.id === id)) throw Error("Unknown building floor " + id);
      wanted = new Set([...visitWanted, id]);
      prune();
      return Boolean(await get(id));
    },
    leave() {
      if (closed) throw Error("Floor streaming is closed");
      revision++; active = null; wanted.clear(); visitWanted.clear();
      prune();
    },
    close() {
      closed = true; revision++; wanted.clear(); visitWanted.clear(); active = null;
      releaseWhere(() => true);
    },
    get status() {
      return {active, wanted: [...wanted], resident: [...entries]
        .filter(([, entry]) => entry.asset).map(([id]) => id),
      pending: [...entries].filter(([, entry]) => !entry.asset).map(([id]) => id)};
    },
  };
}
