function threshold(name, fallback, min, max) {
  if (!process.env[name]) return fallback;
  const value = Number(process.env[name]);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw Object.assign(new Error("Invalid GIS threshold configuration."), {status:503});
  }
  return value;
}
export function gisThresholds() {
  const low = threshold("GIS_LOW_SCORE",40,1,99);
  return {low, healthy:threshold("GIS_HEALTHY_SCORE",70,low+1,100),
    inactivityDays:threshold("GIS_INACTIVE_DAYS",15,1,3650)};
}
