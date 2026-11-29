/**
 * Algorithm Module Entry Point
 */

import { algorithmRegistry } from "./registry";

// Import all algorithm adapters
import bfsAdapter from "./adapters/bfs";
import dfsAdapter from "./adapters/dfs";
import bfsPathfindingAdapter from "./adapters/bfs-pathfinding";
import dfsPathfindingAdapter from "./adapters/dfs-pathfinding";
import dijkstraAdapter from "./adapters/dijkstra";
import aStarAdapter from "./adapters/astar";
import primsAdapter from "./adapters/prims";
import kruskalAdapter from "./adapters/kruskal";
import cycleDetectionAdapter from "./adapters/cycleDetection";
import bellmanFordAdapter from "./adapters/bellmanFord";
import topologicalSortAdapter from "./adapters/topologicalSort";

// Register all algorithms
algorithmRegistry.register(bfsAdapter);
algorithmRegistry.register(dfsAdapter);
algorithmRegistry.register(bfsPathfindingAdapter);
algorithmRegistry.register(dfsPathfindingAdapter);
algorithmRegistry.register(dijkstraAdapter);
algorithmRegistry.register(aStarAdapter);
algorithmRegistry.register(primsAdapter);
algorithmRegistry.register(kruskalAdapter);
algorithmRegistry.register(cycleDetectionAdapter);
algorithmRegistry.register(bellmanFordAdapter);
algorithmRegistry.register(topologicalSortAdapter);

// Export registry and types for use in components
export { algorithmRegistry } from "./registry";
export * from "./types";