import {CsvAgridootSource,columns} from "./csv.mjs";
// Isolated synthetic source for local development and regression tests.
export class MockAgridootSource extends CsvAgridootSource {
 constructor(){
  const data={farmers:"app-1,portal-1,MP,Satna,Rampur",plots:'plot-demo,app-1,MP,Satna,Rampur,2,"POLYGON((80 24,80.001 24,80.001 24.001,80 24))"',
   seasons:"season-demo,plot-demo,Wheat,rabi,2026-11-01,2027-03-15",
   activities:"visit-demo,plot-demo,irrigation,2026-11-12,Demo field visit",
   health:"plot-demo,2026-12-01,35"};
  super(Object.fromEntries(Object.keys(columns).map(k=>[k,columns[k].join(",")+"\n"+data[k]])));
 }
}
