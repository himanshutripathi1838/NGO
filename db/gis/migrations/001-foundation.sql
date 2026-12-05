BEGIN;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE SCHEMA gis;
SET LOCAL search_path = gis, public;

CREATE TABLE state (id text PRIMARY KEY, name text NOT NULL UNIQUE);
CREATE TABLE district (id text PRIMARY KEY, state_id text NOT NULL REFERENCES state, name text NOT NULL, UNIQUE(state_id,name));
CREATE TABLE village (id text PRIMARY KEY, district_id text NOT NULL REFERENCES district, name text NOT NULL, UNIQUE(district_id,name));

-- Portal identifiers are opaque. Authentication continues to use the portal server.
CREATE TABLE ngo (id text PRIMARY KEY, name text NOT NULL);
CREATE TABLE fpo (id text PRIMARY KEY, ngo_id text NOT NULL REFERENCES ngo, name text NOT NULL, UNIQUE(id,ngo_id));
CREATE TABLE crp (id text PRIMARY KEY, fpo_id text NOT NULL REFERENCES fpo, name text NOT NULL, UNIQUE(id,fpo_id));
CREATE TABLE farmer (
  portal_farmer_id text PRIMARY KEY, agridoot_farmer_id text UNIQUE,
  name text NOT NULL, village_id text REFERENCES village,
  ngo_id text NOT NULL, fpo_id text NOT NULL, crp_id text,
  FOREIGN KEY(fpo_id,ngo_id) REFERENCES fpo(id,ngo_id),
  FOREIGN KEY(crp_id,fpo_id) REFERENCES crp(id,fpo_id)
);
CREATE INDEX farmer_branch ON farmer(ngo_id,fpo_id,crp_id);
CREATE TABLE farm_plot (
  id text PRIMARY KEY, farmer_id text NOT NULL REFERENCES farmer,
  village_id text NOT NULL REFERENCES village, area_acre numeric NOT NULL CHECK(area_acre>0),
  boundary geometry(MultiPolygon,4326) NOT NULL CHECK(NOT ST_IsEmpty(boundary) AND ST_IsValid(boundary))
);
CREATE INDEX plot_farmer ON farm_plot(farmer_id);
CREATE INDEX plot_village ON farm_plot(village_id);
CREATE INDEX plot_boundary ON farm_plot USING gist(boundary);
CREATE TABLE crop_season (
  id text PRIMARY KEY, plot_id text NOT NULL REFERENCES farm_plot, crop_name text NOT NULL,
  season text NOT NULL CHECK(season IN ('kharif','rabi','zaid')),
  sowing_date date NOT NULL, expected_harvest_date date CHECK(expected_harvest_date>=sowing_date)
);
CREATE TABLE activity (
  id text PRIMARY KEY, plot_id text NOT NULL REFERENCES farm_plot,
  kind text NOT NULL CHECK(kind IN ('irrigation','fertilizer','spray','other')),
  activity_date date NOT NULL, notes text
);
CREATE INDEX activity_history ON activity(plot_id,activity_date DESC);
CREATE TABLE health_reading (
  plot_id text NOT NULL REFERENCES farm_plot, observed_on date NOT NULL,
  score numeric NOT NULL CHECK(score BETWEEN 0 AND 100), PRIMARY KEY(plot_id,observed_on)
);
CREATE VIEW latest_health AS
  SELECT DISTINCT ON (plot_id) plot_id,observed_on,score
  FROM health_reading ORDER BY plot_id,observed_on DESC;

-- Location totals use plot geography; every row retains its owning branch.
-- Scope filtering must precede aggregation in future dashboard endpoints.
CREATE MATERIALIZED VIEW plot_summary AS
  SELECT p.id AS plot_id,p.farmer_id,f.ngo_id,f.fpo_id,f.crp_id,
         d.state_id,v.district_id,p.village_id,p.area_acre,h.observed_on,h.score
  FROM farm_plot p JOIN farmer f ON f.portal_farmer_id=p.farmer_id
  JOIN village v ON v.id=p.village_id JOIN district d ON d.id=v.district_id
  LEFT JOIN latest_health h ON h.plot_id=p.id;
CREATE UNIQUE INDEX plot_summary_id ON plot_summary(plot_id);
CREATE INDEX plot_summary_branch ON plot_summary(ngo_id,fpo_id,crp_id);
CREATE INDEX plot_summary_location ON plot_summary(state_id,district_id,village_id);

CREATE MATERIALIZED VIEW scope_summary AS
  SELECT ngo_id,fpo_id,crp_id,state_id,district_id,
    grouping(ngo_id,fpo_id,crp_id,state_id,district_id) AS grouping_mask,
    count(DISTINCT farmer_id) AS mapped_farmers, count(*) AS plots,
    sum(area_acre) AS area_acre,
    sum(score*area_acre)/nullif(sum(area_acre) FILTER (WHERE score IS NOT NULL),0) AS weighted_health
  FROM plot_summary
  GROUP BY GROUPING SETS ((ngo_id),(ngo_id,fpo_id),(ngo_id,fpo_id,crp_id),
                          (ngo_id,state_id),(ngo_id,state_id,district_id));
COMMIT;
