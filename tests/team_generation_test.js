const assert = require("node:assert/strict");
const {
  POSITIONS,
  createDefaultSkillBands,
  validateGeneration,
  makeTeams,
} = require("../src/team_generation.js");

function player(id, position, skill, preallocatedTeam = null) {
  return {
    id,
    currentTeam: "NEW",
    name: `${position}-${id}`,
    position,
    skill,
    practices: 1.5,
    preallocatedTeam,
  };
}

function playersByPosition(skillMap) {
  const players = [];
  let id = 1;

  Object.entries(skillMap).forEach(([position, skills]) => {
    skills.forEach(skill => {
      players.push(player(id, position, skill));
      id++;
    });
  });

  return players;
}

function positionSet(team) {
  return new Set(team.map(item => item.position));
}

function sizeDiff(teams) {
  const sizes = teams.map(team => team.length);
  return Math.max(...sizes) - Math.min(...sizes);
}

function testMissingRoleBlocksGeneration() {
  const players = playersByPosition({
    PG: [10, 8, 6],
    SG: [10, 8, 6, 4],
    SF: [10, 8, 6, 4],
    PF: [10, 8, 6, 4],
    C: [10, 8, 6, 4],
  });

  const result = validateGeneration(players, 4);

  assert.equal(result.ok, false);
  assert.match(result.message, /only 3 PG players available/);
  assert.deepEqual(makeTeams(players, "skill_stacked", 4), []);
}

function testDefaultBandsScaleToRosterRange() {
  const players = [2, 3, 4, 5, 6, 7, 8, 9].map((skill, index) => player(index + 1, "PG", skill));

  assert.deepEqual(createDefaultSkillBands(4, players), [
    { min: 7, max: 9 },
    { min: 5, max: 7 },
    { min: 3, max: 5 },
    { min: 2, max: 4 },
  ]);
}

function testStackedModeOrdersEachPositionBySkill() {
  const players = playersByPosition(Object.fromEntries(
    POSITIONS.map(position => [position, [10, 8, 6, 4]])
  ));

  const teams = makeTeams(players, "skill_stacked", 4, {
    skillBands: [
      { min: 10, max: 10 },
      { min: 8, max: 8 },
      { min: 6, max: 6 },
      { min: 4, max: 4 },
    ],
  });

  assert.equal(teams.length, 4);
  teams.forEach((team, index) => {
    assert.equal(team.length, 5);
    assert.deepEqual(positionSet(team), new Set(POSITIONS));
    assert.deepEqual(new Set(team.map(item => item.skill)), new Set([10 - (index * 2)]));
  });
}

function testStackedModeBalancesExtraPlayersAndKeepsTopBandClean() {
  const players = playersByPosition({
    PG: [10, 9, 8, 6, 5, 5, 4, 3, 2],
    SG: [8, 7, 5, 3, 2],
    SF: [9, 8, 7, 6, 5, 4, 3, 3, 2, 1],
    PF: [8, 7, 6, 5, 4, 4, 3, 2, 2],
    C: [10, 8, 7, 5, 4, 3, 2, 2, 1],
  });

  const teams = makeTeams(players, "skill_stacked", 4, {
    skillBands: [
      { min: 7, max: 10 },
      { min: 5, max: 8 },
      { min: 3, max: 6 },
      { min: 1, max: 4 },
    ],
  });

  assert.equal(sizeDiff(teams) <= 1, true);
  teams.forEach(team => {
    POSITIONS.forEach(position => {
      assert.equal(positionSet(team).has(position), true);
    });
  });
  assert.deepEqual(teams[0].filter(item => item.skill < 7), []);
}

function testPreallocationWinsOverSkillBand() {
  const players = playersByPosition({
    PG: [10, 8, 6, 4],
    SG: [10, 8, 6, 4],
    SF: [10, 8, 6, 4],
    PF: [10, 8, 6, 4],
    C: [10, 8, 6, 4],
  });
  players.push(player(999, "PG", 1, 1));

  const teams = makeTeams(players, "skill_stacked", 4, {
    skillBands: [
      { min: 7, max: 10 },
      { min: 5, max: 8 },
      { min: 3, max: 6 },
      { min: 1, max: 4 },
    ],
  });

  assert.equal(teams[0].some(item => item.id === 999 && item.skill === 1), true);
}

function testTwoGoodTwoBadSplitsEveryPositionBySkillFirst() {
  const players = playersByPosition({
    PG: [10, 8, 6, 4],
    SG: [10, 8, 6, 4],
    SF: [10, 8, 6, 4],
    PF: [10, 8, 6, 4],
    C: [10, 8, 7, 6, 2],
  });

  const teams = makeTeams(players, "skill_two_good_two_bad", 4);
  const goodPlayers = teams[0].concat(teams[1]);
  const badPlayers = teams[2].concat(teams[3]);

  assert.equal(sizeDiff(teams) <= 1, true);
  teams.forEach(team => {
    POSITIONS.forEach(position => {
      assert.equal(positionSet(team).has(position), true);
    });
  });

  POSITIONS.forEach(position => {
    const goodSkills = goodPlayers.filter(item => item.position === position).map(item => item.skill);
    const badSkills = badPlayers.filter(item => item.position === position).map(item => item.skill);

    assert.equal(
      Math.min(...goodSkills) >= Math.max(...badSkills),
      true,
      `${position} split crossed: good ${goodSkills.join(", ")} bad ${badSkills.join(", ")}`
    );
  });
}

function testTwoGoodTwoBadManualPreallocationWins() {
  const players = playersByPosition({
    PG: [10, 8, 6, 4],
    SG: [10, 8, 6, 4],
    SF: [10, 8, 6, 4],
    PF: [10, 8, 6, 4],
    C: [8, 7, 6],
  });
  players.push(player(998, "C", 10, 3));
  players.push(player(999, "C", 2, 1));

  const teams = makeTeams(players, "skill_two_good_two_bad", 4);

  assert.equal(teams[2].some(item => item.id === 998 && item.skill === 10), true);
  assert.equal(teams[0].some(item => item.id === 999 && item.skill === 2), true);
}

testMissingRoleBlocksGeneration();
testDefaultBandsScaleToRosterRange();
testStackedModeOrdersEachPositionBySkill();
testStackedModeBalancesExtraPlayersAndKeepsTopBandClean();
testPreallocationWinsOverSkillBand();
testTwoGoodTwoBadSplitsEveryPositionBySkillFirst();
testTwoGoodTwoBadManualPreallocationWins();

console.log("team_generation tests passed");
