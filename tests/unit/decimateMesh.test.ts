import { describe, expect, it } from "vitest";
import { decimateTriangleSoup, IMPORT_DECIMATION_TRIANGLE_BUDGET } from "@/lib/decimateMesh";

// Build a flat NxN grid as a non-indexed triangle soup (2 triangles per cell, 9 floats each).
function planeSoup(cells: number): number[] {
  const positions: number[] = [];
  for (let y = 0; y < cells; y += 1) {
    for (let x = 0; x < cells; x += 1) {
      positions.push(x, y, 0, x + 1, y, 0, x + 1, y + 1, 0);
      positions.push(x, y, 0, x + 1, y + 1, 0, x, y + 1, 0);
    }
  }
  return positions;
}

describe("decimateTriangleSoup", () => {
  it("exposes a triangle budget under the manifold fast-path ceiling", () => {
    expect(IMPORT_DECIMATION_TRIANGLE_BUDGET).toBeLessThanOrEqual(150_000);
    expect(IMPORT_DECIMATION_TRIANGLE_BUDGET).toBeGreaterThan(0);
  });

  it("leaves meshes at or below the budget untouched", async () => {
    const soup = planeSoup(2); // 8 triangles
    const result = await decimateTriangleSoup(soup, undefined, 1000);
    expect(result.decimated).toBe(false);
    expect(result.positions).toBe(soup); // same reference, no copy
    expect(result.triangleCount).toBe(8);
  });

  it("simplifies an oversized mesh to fewer, still-valid triangles", async () => {
    const soup = planeSoup(40); // 3200 triangles
    const inputTriangles = soup.length / 9;
    const result = await decimateTriangleSoup(soup, undefined, 100);

    expect(result.decimated).toBe(true);
    expect(result.triangleCount).toBeGreaterThan(0);
    expect(result.triangleCount).toBeLessThan(inputTriangles);
    expect(result.positions.length).toBe(result.triangleCount * 9);
    expect(result.positions.every((value) => Number.isFinite(value))).toBe(true);
    // Normals are dropped so downstream geometry building recomputes them from the new topology.
    expect(result.normals).toBeUndefined();
  });

  it("returns the original when the soup is too small to be a triangle", async () => {
    const result = await decimateTriangleSoup([0, 0, 0], undefined, 1);
    expect(result.decimated).toBe(false);
    expect(result.triangleCount).toBe(0);
  });
});
