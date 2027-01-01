const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Article = sequelize.define('Article', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      len: [5, 200]
    }
  },
  content: {
    type: DataTypes.TEXT,
    allowNull: true,
    validate: {
      len: [0, 50000]
    }
  },
  summary: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  bannerImageUrl: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '/images/branding/news default.png'
  },
  coverMetadata: { type: DataTypes.JSON, allowNull: true },
  coverImageId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'MediaAssets',
      key: 'id'
    },
    onDelete: 'SET NULL'
  },
  mapLat: { type: DataTypes.DOUBLE, allowNull: true },
  mapLng: { type: DataTypes.DOUBLE, allowNull: true },
  hasScenePhotos: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  authorId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'Users',
      key: 'id'
    }
  },
  status: {
    type: DataTypes.ENUM('draft', 'published', 'archived'),
    defaultValue: 'draft',
    allowNull: false
  },
  publishedAt: {
    type: DataTypes.DATE,
    allowNull: true
  },
  category: {
    type: DataTypes.STRING,
    allowNull: true
  },
  type: {
    type: DataTypes.ENUM('personal', 'articles', 'news', 'video', 'analysis'),
    defaultValue: 'personal',
    allowNull: false
  },
  newsPriority: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'normal' },
  priorityUntil: DataTypes.DATE,
  prioritySetAt: DataTypes.DATE,
  newsApprovedAt: {
    type: DataTypes.DATE,
    allowNull: true
  },
  newsApprovedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'Users',
      key: 'id'
    }
  },
  hideAuthor: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  commentsEnabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
    allowNull: false
  },
  commentsLocked: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  sourceUrl: {
    type: DataTypes.STRING,
    allowNull: true
  },
  sourceProvider: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  sourceMeta: {
    type: DataTypes.JSON,
    allowNull: true
  },
  embedUrl: {
    type: DataTypes.STRING,
    allowNull: true
  },
  embedHtml: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  timestamps: true
});

module.exports = Article;
