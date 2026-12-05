-- Synthetic development records. Run once in the local demo database.
BEGIN;
SET LOCAL search_path = gis, public;
INSERT INTO state VALUES ('mp','Madhya Pradesh'),('up','Uttar Pradesh');
INSERT INTO district VALUES ('satna','mp','Satna'),('rewa','mp','Rewa'),('banda','up','Banda'),('chitrakoot','up','Chitrakoot');
INSERT INTO village SELECT 'v'||n,(ARRAY['satna','rewa','banda','chitrakoot'])[1+(n-1)%4],'Demo village '||n FROM generate_series(1,8) n;
INSERT INTO ngo SELECT 'ngo-'||n,'Demo Partner '||n FROM generate_series(1,2) n;
INSERT INTO fpo SELECT 'fpo-'||n,'ngo-'||(1+(n-1)/3),'Demo FPO '||n FROM generate_series(1,6) n;
INSERT INTO crp SELECT 'crp-'||n,'fpo-'||(1+(n-1)/4),'Demo CRP '||n FROM generate_series(1,24) n;
INSERT INTO farmer
 SELECT 'demo-farmer-'||n,'demo-app-'||n,'Demo Farmer '||n,'v'||(1+(n-1)%8),
        'ngo-'||(1+(n-1)/120),'fpo-'||(1+(n-1)/40),'crp-'||(1+(n-1)/10)
 FROM generate_series(1,240) n;

-- Each tenth farmer has a second plot. Polygons are illustrative rectangles.
WITH plots AS (
 SELECT n,k,1+(n+k-2)%8 AS v
 FROM generate_series(1,240) n CROSS JOIN generate_series(1,2) k WHERE k=1 OR n%10=0
), positions AS (
 SELECT *, (ARRAY[80.83,81.30,80.33,80.92])[1+(v-1)%4]+(n%20)*0.002 AS x,
           (ARRAY[24.58,24.54,25.48,25.20])[1+(v-1)%4]+(n/20)*0.002 AS y
 FROM plots
), shapes AS (
 SELECT *,ST_Multi(ST_MakeEnvelope(x,y,x+0.0008+k*0.0001,y+0.0007,4326)) AS geom FROM positions
)
INSERT INTO farm_plot SELECT 'plot-'||n||'-'||k,'demo-farmer-'||n,'v'||v,
 round((ST_Area(geom::geography)/4046.8564224)::numeric,4),geom FROM shapes;
INSERT INTO crop_season
 SELECT 'crop-'||id,id,(ARRAY['Wheat','Mustard','Gram'])[1+length(id)%3],'rabi',
        DATE '2026-11-01',DATE '2027-03-15' FROM farm_plot;
INSERT INTO activity
 SELECT 'activity-'||id,id,'irrigation',CURRENT_DATE-(row_number() OVER(ORDER BY id)%25)::int,'Demo field visit' FROM farm_plot;
INSERT INTO health_reading
 SELECT id,CURRENT_DATE-days,mod(length(id)*11+ascii(right(farmer_id,1))*7+days,101)
 FROM farm_plot CROSS JOIN (VALUES(0),(7),(14)) dates(days)
 WHERE id<>'plot-1-1';
REFRESH MATERIALIZED VIEW plot_summary;
REFRESH MATERIALIZED VIEW scope_summary;
COMMIT;
