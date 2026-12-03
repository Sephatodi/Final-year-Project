const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const DiagnosticRecord = sequelize.define('DiagnosticRecord', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  userId: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    },
    onDelete: 'CASCADE'
  },
  species: {
    type: DataTypes.STRING(50),
    allowNull: false
  },
  ageGroup: {
    type: DataTypes.STRING(20),
    allowNull: true
  },
  symptoms: {
    type: DataTypes.JSONB,
    defaultValue: []
  },
  freeText: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  region: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  season: {
    type: DataTypes.STRING(20),
    allowNull: true
  },
  herdSize: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  affectedCount: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  durationDays: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  images: {
    type: DataTypes.JSONB,
    defaultValue: []
  },
  result: {
    type: DataTypes.JSONB,
    allowNull: false
  }
}, {
  tableName: 'diagnostic_records',
  timestamps: true,
  createdAt: 'createdAt',
  updatedAt: false,
  indexes: [
    { fields: ['userId'] },
    { fields: ['species'] },
    { fields: ['createdAt'] },
    { fields: ['userId', 'createdAt'] }
  ]
});

// Associations
DiagnosticRecord.associate = (models) => {
  DiagnosticRecord.belongsTo(models.User, {
    foreignKey: 'userId',
    as: 'user'
  });
};

module.exports = DiagnosticRecord;