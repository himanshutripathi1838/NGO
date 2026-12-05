import {gisThresholds} from "./thresholds.mjs";
import { gisFarmerScope } from "./access.mjs";

// Authorize against current portal links before looking up imported plot data.
export async function farmerDetail(all, viewerId, farmerId, query) {
  await gisFarmerScope(all, viewerId, farmerId);
  const [profile] = await all("SELECT id,name,village FROM accounts WHERE id=? AND role=4", farmerId);
  const thresholds = gisThresholds();
  const plots = await query(`
    SELECT p.id, p.area_acre::float8 AS "areaAcres", v.name AS village,
           d.name AS district, s.name AS state, ST_AsGeoJSON(p.boundary)::json AS geometry,
           COALESCE((SELECT json_agg(json_build_object('name',crop_name,'season',season,
             'sown',sowing_date,'harvest',expected_harvest_date) ORDER BY sowing_date DESC,id)
             FROM gis.crop_season WHERE plot_id=p.id),'[]') AS seasons,
           COALESCE((SELECT json_agg(json_build_object('kind',kind,'date',activity_date,
             'notes',notes) ORDER BY activity_date DESC,id)
             FROM gis.activity WHERE plot_id=p.id),'[]') AS activities,
           COALESCE((SELECT json_agg(json_build_object('date',observed_on,'score',score)
             ORDER BY observed_on) FROM gis.health_reading WHERE plot_id=p.id),'[]') AS readings,
           NOT EXISTS(SELECT FROM gis.activity WHERE plot_id=p.id
             AND activity_date>CURRENT_DATE-$2::int AND activity_date<=CURRENT_DATE) AS inactive
    FROM gis.farm_plot p JOIN gis.village v ON v.id=p.village_id
    JOIN gis.district d ON d.id=v.district_id JOIN gis.state s ON s.id=d.state_id
    WHERE p.farmer_id=$1 ORDER BY p.id`, [farmerId, thresholds.inactivityDays]);
  return {profile, plots, thresholds};
}
