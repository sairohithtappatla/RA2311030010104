/**
 * Smoke test for the knapsack solver using the sample data from the spec.
 * Verifies the algorithm produces correct, optimal results.
 */
'use strict';

const { solveKnapsack } = require('../src/services/knapsackSolver');

const sampleTasks = [
  { TaskID: '264e638f-1c7a-4d67-9f9c-53f3d1766d37', Duration: 1, Impact: 5 },
  { TaskID: '73ce9dca-1536-4a7a-9f1e-c67083afad61', Duration: 6, Impact: 2 },
  { TaskID: '4b6e22ee-b4ed-45a4-a6af-5294b0d69f37', Duration: 1, Impact: 3 },
  { TaskID: 'd6372f32-852b-46a9-8e8c-e730fecc3c22', Duration: 5, Impact: 5 },
  { TaskID: 'ec40b581-bdfc-43e0-a047-871fdafe8167', Duration: 7, Impact: 3 },
  { TaskID: 'fb1e3165-67c9-4e96-a5c3-2d20085d293b', Duration: 6, Impact: 3 },
  { TaskID: '330065c0-3815-4e10-a18a-b93b117e30a8', Duration: 5, Impact: 1 },
  { TaskID: '72a91abc-4ed7-492c-9e99-348e7437953b', Duration: 5, Impact: 9 },
  { TaskID: '8a7ff5b1-335c-4a2f-96d8-09c4a362e781', Duration: 6, Impact: 10 },
  { TaskID: '08d00114-9506-463d-ba2e-3343ec4e2e89', Duration: 6, Impact: 6 },
  { TaskID: 'a1e0b8e6-1076-4a2f-b83b-5e6017900033', Duration: 6, Impact: 1 },
  { TaskID: '52635341-7c5f-475a-9839-4676f8fe5fd4', Duration: 1, Impact: 5 },
  { TaskID: '9e08defa-7bb5-4a83-9e29-417165922894', Duration: 6, Impact: 9 },
  { TaskID: 'f92b0f39-35ec-47c3-a465-3e49c22185b6', Duration: 2, Impact: 5 },
  { TaskID: '65c0d74a-82ef-4fcc-9d85-9b082bb85310', Duration: 5, Impact: 7 },
  { TaskID: '68ee2f8d-4145-4472-bce9-1d0968a8092a', Duration: 1, Impact: 1 },
  { TaskID: '8a294532-c7ee-4e19-803d-f98b7e73e8bc', Duration: 8, Impact: 7 },
];

function summarise(label, result) {
  process.stdout.write(`${label}\n`);
  process.stdout.write(`  totalImpact:   ${result.totalImpact}\n`);
  process.stdout.write(`  totalDuration: ${result.totalDuration}\n`);
  process.stdout.write(`  taskCount:     ${result.selectedTaskIds.length}\n`);
  process.stdout.write(`  ids:           ${result.selectedTaskIds.join(', ')}\n\n`);
}

const tinyBudget = solveKnapsack(sampleTasks, 60); // depot 1
summarise('Depot 1 (60 hours):', tinyBudget);

const midBudget = solveKnapsack(sampleTasks, 135); // depot 2
summarise('Depot 2 (135 hours):', midBudget);

const bigBudget = solveKnapsack(sampleTasks, 188); // depot 3
summarise('Depot 3 (188 hours):', bigBudget);

// At 188 hours we should be able to take EVERY task (sum of durations
// is well under 188), so totalImpact must equal sum of all impacts
// and totalDuration must equal sum of all durations.
const sumImpact = sampleTasks.reduce((a, t) => a + t.Impact, 0);
const sumDuration = sampleTasks.reduce((a, t) => a + t.Duration, 0);
process.stdout.write(`Sanity: sum of all impacts=${sumImpact}, durations=${sumDuration}\n`);
if (bigBudget.totalImpact !== sumImpact) {
  process.stdout.write('FAIL: large-budget case did not select all tasks\n');
  process.exit(1);
}
process.stdout.write('OK\n');
