// Resolve GIS access from the portal hierarchy on every request. GIS imports may
// lag a reassignment, so imported NGO/FPO/CRP columns cannot grant permission.
export async function gisFarmerScope(all, viewerId, requestedFarmerId) {
  const params = [viewerId];
  let filter = '';
  if (requestedFarmerId !== undefined) {
    filter = ' AND id = ?';
    params.push(requestedFarmerId);
  }
  const rows = await all(
    `WITH RECURSIVE branch(id, role) AS (
       SELECT id, role FROM accounts WHERE id = ?
       UNION ALL
       SELECT child.id, child.role FROM accounts AS child
       JOIN branch ON child.parent_id = branch.id
     )
     SELECT id FROM branch WHERE role = 4${filter} ORDER BY id`,
    ...params
  );
  if (requestedFarmerId !== undefined && rows.length === 0) {
    throw Object.assign(new Error('Farmer is outside your GIS scope.'), {status: 403});
  }
  return {farmerIds: rows.map(row => row.id)};
}

export const gisScopePath = /^\/api\/gis\/scope(?:\/([^/]+))?$/;
