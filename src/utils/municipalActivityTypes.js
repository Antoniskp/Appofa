const { Op } = require('sequelize');

const problems = ['problem', 'problem_request'];

function filterActivityType(where, view) {
  if (view === 'issues') where.type = { [Op.in]: problems };
  if (view === 'proposals') where.type = { [Op.notIn]: problems };
}

module.exports = { problems, filterActivityType };
