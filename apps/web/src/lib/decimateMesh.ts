import { MeshoptSimplifier } from "meshoptimizer";

// Imported meshes above this triangle count are simplified on import. 50,000 sits well under
// IMPORTED_EXACT_BOOLEAN_TRIANGLE_LIMIT (the manifold fast-path ceiling for booleans) so cuts stay
// fast, keeps the viewport responsive on modest hardware, and meshoptimizer's geometric error at
// this budget is visually imperceptible (~2e-4 of the model's size on typical high-resolution STL
// exports).
export const IMPORT_DECIMATION_TRIANGLE_BUDGET = 50_000;

// meshoptimizer's simplify() stops when it either reaches the triangle budget or exceeds this
// relative error. We want to reliably reach the budget (so booleans stay on the fast path), so the
// cap is generous; in practice the achieved error is far smaller.
const SIMPLIFY_TARGET_ERROR = 0.05;

export interface DecimatedTriangleSoup {
  positions: number[];
  normals: number[] | undefined;
  triangleCount: number;
  decimated: boolean;
}

function unchanged(positions: number[], normals: number[] | undefined): DecimatedTriangleSoup {
  return { positions, normals, triangleCount: Math.floor(positions.length / 9), decimated: false };
}

/**
 * Simplify a non-indexed triangle soup (9 floats per triangle) down to `budget` triangles using
 * meshoptimizer. Meshes already at or below the budget are returned untouched. The result stays a
 * non-indexed soup so the rest of the app (which assumes that layout) is unaffected; normals are
 * dropped because downstream geometry building recomputes them from the simplified topology.
 */
export async function decimateTriangleSoup(
  positions: number[],
  normals: number[] | undefined,
  budget: number = IMPORT_DECIMATION_TRIANGLE_BUDGET,
): Promise<DecimatedTriangleSoup> {
  const triangleCount = Math.floor(positions.length / 9);
  if (triangleCount <= budget || positions.length < 9) {
    return unchanged(positions, normals);
  }

  await MeshoptSimplifier.ready;
  if (!MeshoptSimplifier.supported) {
    return unchanged(positions, normals);
  }

  const vertexCount = Math.floor(positions.length / 3);
  const soup = new Float32Array(positions);

  // Weld coincident positions into an indexed mesh so the simplifier can collapse shared edges.
  const remap = MeshoptSimplifier.generatePositionRemap(soup, 3);
  let uniqueCount = 0;
  for (let i = 0; i < remap.length; i += 1) {
    if (remap[i] + 1 > uniqueCount) uniqueCount = remap[i] + 1;
  }
  const uniquePositions = new Float32Array(uniqueCount * 3);
  const indices = new Uint32Array(vertexCount);
  for (let i = 0; i < vertexCount; i += 1) {
    const dest = remap[i];
    uniquePositions[dest * 3] = soup[i * 3];
    uniquePositions[dest * 3 + 1] = soup[i * 3 + 1];
    uniquePositions[dest * 3 + 2] = soup[i * 3 + 2];
    indices[i] = dest;
  }

  const [simplifiedIndices] = MeshoptSimplifier.simplify(
    indices,
    uniquePositions,
    3,
    budget * 3,
    SIMPLIFY_TARGET_ERROR,
    ["LockBorder"],
  );

  const outTriangleCount = Math.floor(simplifiedIndices.length / 3);
  if (outTriangleCount < 1 || outTriangleCount >= triangleCount) {
    // The simplifier could not reduce the mesh (already minimal, degenerate, or locked); keep the
    // original rather than shipping an empty or larger result.
    return unchanged(positions, normals);
  }

  // Expand back to a non-indexed triangle soup.
  const outPositions = new Array<number>(simplifiedIndices.length * 3);
  for (let i = 0; i < simplifiedIndices.length; i += 1) {
    const vertex = simplifiedIndices[i];
    outPositions[i * 3] = uniquePositions[vertex * 3];
    outPositions[i * 3 + 1] = uniquePositions[vertex * 3 + 1];
    outPositions[i * 3 + 2] = uniquePositions[vertex * 3 + 2];
  }

  return { positions: outPositions, normals: undefined, triangleCount: outTriangleCount, decimated: true };
}
