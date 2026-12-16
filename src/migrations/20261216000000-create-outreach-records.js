module.exports = {
  async up(query, T) {
    await query.createTable('OutreachRecords', {
      id: { type: T.INTEGER, autoIncrement: true, primaryKey: true },
      kind: { type: T.STRING, allowNull: false },
      category: T.STRING,
      name: T.STRING,
      email: T.STRING,
      language: T.STRING,
      subject: T.STRING,
      body: T.TEXT,
      contactId: { type: T.INTEGER, references: { model: 'OutreachRecords', key: 'id' }, onDelete: 'SET NULL' },
      status: T.STRING,
      followUp: T.DATEONLY,
      sentAt: T.DATE,
      version: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
      createdAt: { type: T.DATE, allowNull: false },
      updatedAt: { type: T.DATE, allowNull: false },
    });
  },
  async down(query) {
    await query.dropTable('OutreachRecords');
  },
};
