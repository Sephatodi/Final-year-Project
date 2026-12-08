/**
 * galleryController.js - Public Gallery/Collection controller for FarmAID
 * Handles public-facing gallery operations
 */

const { asyncHandler } = require('../utils/helpers');
const { AppError, ERROR_CODES } = require('../utils/constants');
const { pgPool } = require('../config/database');
const logger = require('../utils/logger');

// In-memory store for gallery media (in production, use database)
// This mirrors the admin controller's media library
const galleryMediaStore = new Map();

// Initialize with demo data
const demoMedia = [
  {
    id: 'media_1',
    filename: 'cattle-herd-01.jpg',
    originalName: 'Cattle Herd Grazing',
    path: '/uploads/media/cattle-herd-01.jpg',
    url: 'https://images.unsplash.com/photo-1500595046743-cd271d694d30?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1500595046743-cd271d694d30?w=400&q=80',
    size: 2457600,
    mimetype: 'image/jpeg',
    title: 'Healthy Brahman Cattle Herd',
    description: 'A thriving herd of Brahman cattle grazing in the Kalahari region. This farmer implemented rotational grazing techniques learned through FarmAID.',
    tags: ['cattle', 'brahman', 'kalahari', 'grazing'],
    collection: 'our-collection',
    status: 'approved',
    uploadedBy: 'Field Agent John',
    uploadCode: 'FARM2024',
    uploadedAt: '2024-01-15T10:30:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-01-15T11:00:00Z',
    views: 128,
    likes: 42,
    shares: 15
  },
  {
    id: 'media_2',
    filename: 'goat-farm-02.jpg',
    originalName: 'Goat Farm Success Story',
    path: '/uploads/media/goat-farm-02.jpg',
    url: 'https://images.unsplash.com/photo-1516403520115-6e6b4b4e4c5a?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1516403520115-6e6b4b4e4c5a?w=400&q=80',
    size: 1894400,
    mimetype: 'image/jpeg',
    title: 'Boer Goat Farming Success',
    description: 'Successful Boer goat farming operation in Ghanzi. This farmer increased herd size by 40% using FarmAID\'s breeding calendar.',
    tags: ['goats', 'boer', 'farming', 'ghazi', 'success'],
    collection: 'our-collection',
    status: 'approved',
    uploadedBy: 'Rider Maria',
    uploadCode: 'FARM2024',
    uploadedAt: '2024-01-20T14:20:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-01-21T09:15:00Z',
    views: 95,
    likes: 38,
    shares: 8
  },
  {
    id: 'media_3',
    filename: 'poultry-setup-03.jpg',
    originalName: 'Modern Poultry Setup',
    path: '/uploads/media/poultry-setup-03.jpg',
    url: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=400&q=80',
    size: 3120000,
    mimetype: 'image/jpeg',
    title: 'Modern Layer Poultry House',
    description: 'Modern layer poultry housing with automated feeding and climate control. Disease incidence reduced by 60%.',
    tags: ['poultry', 'layers', 'automation', 'housing', 'technology'],
    collection: 'success-stories',
    status: 'approved',
    uploadedBy: 'Vet Dr. Sarah',
    uploadCode: 'DEMO2024',
    uploadedAt: '2024-01-25T08:45:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-01-25T10:00:00Z',
    views: 203,
    likes: 56,
    shares: 23
  },
  {
    id: 'media_4',
    filename: 'dairy-parlor-04.jpg',
    originalName: 'Dairy Cattle Milking Parlor',
    path: '/uploads/media/dairy-parlor-04.jpg',
    url: 'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?w=400&q=80',
    size: 2876000,
    mimetype: 'image/jpeg',
    title: 'Dairy Cattle Milking Parlor',
    description: 'Newly installed milking parlor at a dairy cooperative. Milk production increased by 25% with proper hygiene protocols.',
    tags: ['dairy', 'cattle', 'milking', 'cooperative', 'production'],
    collection: 'our-collection',
    status: 'approved',
    uploadedBy: 'Field Agent Peter',
    uploadCode: 'FARM2024',
    uploadedAt: '2024-02-01T11:15:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-02-02T08:30:00Z',
    views: 87,
    likes: 31,
    shares: 12
  },
  {
    id: 'media_5',
    filename: 'sheep-shearing-05.jpg',
    originalName: 'Sheep Shearing Demonstration',
    path: '/uploads/media/sheep-shearing-05.jpg',
    url: 'https://images.unsplash.com/photo-1564760055775-d63b17a55c44?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1564760055775-d63b17a55c44?w=400&q=80',
    size: 1987000,
    mimetype: 'image/jpeg',
    title: 'Sheep Shearing Demonstration',
    description: 'Annual sheep shearing event at a communal farm. Farmers learned proper techniques to improve wool quality.',
    tags: ['sheep', 'shearing', 'wool', 'training', 'community'],
    collection: 'field-reports',
    status: 'approved',
    uploadedBy: 'Rider Thabo',
    uploadCode: 'RIDER001',
    uploadedAt: '2024-02-10T09:30:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-02-11T10:00:00Z',
    views: 72,
    likes: 27,
    shares: 5
  },
  {
    id: 'media_6',
    filename: 'pig-biosecurity-06.jpg',
    originalName: 'Pig Farm Biosecurity Setup',
    path: '/uploads/media/pig-biosecurity-06.jpg',
    url: 'https://images.unsplash.com/photo-1593079831268-3381b0db4a77?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1593079831268-3381b0db4a77?w=400&q=80',
    size: 3456000,
    mimetype: 'image/jpeg',
    title: 'Pig Farm Biosecurity Setup',
    description: 'Implementing biosecurity measures at a commercial pig farm. African Swine Fever prevention protocols in action.',
    tags: ['pigs', 'biosecurity', 'disease-prevention', 'commercial'],
    collection: 'success-stories',
    status: 'approved',
    uploadedBy: 'Vet Dr. James',
    uploadCode: 'DEMO2024',
    uploadedAt: '2024-02-15T13:20:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-02-16T09:00:00Z',
    views: 156,
    likes: 45,
    shares: 18
  },
  {
    id: 'media_7',
    filename: 'rabbit-farming-07.jpg',
    originalName: 'Rabbit Farming for Nutrition',
    path: '/uploads/media/rabbit-farming-07.jpg',
    url: 'https://images.unsplash.com/photo-1585110396000-c9ffd4e4b308?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1585110396000-c9ffd4e4b308?w=400&q=80',
    size: 1654000,
    mimetype: 'image/jpeg',
    title: 'Rabbit Farming for Nutrition',
    description: 'Small-scale rabbit farming project for household nutrition. Low-cost protein source for rural families.',
    tags: ['rabbits', 'nutrition', 'small-scale', 'household'],
    collection: 'our-collection',
    status: 'approved',
    uploadedBy: 'Field Agent Grace',
    uploadCode: 'FARM2024',
    uploadedAt: '2024-02-20T10:00:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-02-21T11:00:00Z',
    views: 65,
    likes: 23,
    shares: 7
  },
  {
    id: 'media_8',
    filename: 'telehealth-08.jpg',
    originalName: 'Veterinary Field Consultation',
    path: '/uploads/media/telehealth-08.jpg',
    url: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=400&q=80',
    size: 2234000,
    mimetype: 'image/jpeg',
    title: 'Veterinary Field Consultation',
    description: 'Remote veterinary consultation via FarmAID telehealth. Farmer received treatment plan without traveling to town.',
    tags: ['telehealth', 'veterinary', 'consultation', 'remote-care'],
    collection: 'field-reports',
    status: 'approved',
    uploadedBy: 'Rider Kelebogile',
    uploadCode: 'DEMO2024',
    uploadedAt: '2024-02-25T15:45:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-02-26T08:00:00Z',
    views: 178,
    likes: 52,
    shares: 29
  },
  {
    id: 'media_9',
    filename: 'vaccination-09.jpg',
    originalName: 'Cattle Vaccination Campaign',
    path: '/uploads/media/vaccination-09.jpg',
    url: 'https://images.unsplash.com/photo-1551135049-8a33b5883816?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1551135049-8a33b5883816?w=400&q=80',
    size: 2987000,
    mimetype: 'image/jpeg',
    title: 'Cattle Vaccination Campaign',
    description: 'Community-wide cattle vaccination campaign organized through FarmAID. Over 500 cattle vaccinated against FMD.',
    tags: ['cattle', 'vaccination', 'fmd', 'campaign', 'community'],
    collection: 'our-collection',
    status: 'approved',
    uploadedBy: 'Vet Dr. Patricia',
    uploadCode: 'FARM2024',
    uploadedAt: '2024-03-01T08:00:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-03-01T12:00:00Z',
    views: 234,
    likes: 67,
    shares: 35
  },
  {
    id: 'media_10',
    filename: 'fodder-10.jpg',
    originalName: 'Fodder Production for Dry Season',
    path: '/uploads/media/fodder-10.jpg',
    url: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=400&q=80',
    size: 2145000,
    mimetype: 'image/jpeg',
    title: 'Fodder Production for Dry Season',
    description: 'Farmer producing hay and silage for dry season feeding. Ensures livestock nutrition year-round.',
    tags: ['fodder', 'hay', 'silage', 'dry-season', 'nutrition'],
    collection: 'success-stories',
    status: 'approved',
    uploadedBy: 'Field Agent Moses',
    uploadCode: 'FARM2024',
    uploadedAt: '2024-03-05T12:30:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-03-06T10:00:00Z',
    views: 81,
    likes: 29,
    shares: 11
  },
  {
    id: 'media_11',
    filename: 'goat-milk-11.jpg',
    originalName: 'Goat Milk Processing Unit',
    path: '/uploads/media/goat-milk-11.jpg',
    url: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=400&q=80',
    size: 2765000,
    mimetype: 'image/jpeg',
    title: 'Goat Milk Processing Unit',
    description: 'New goat milk processing unit at a women\'s cooperative. Value addition creating income opportunities.',
    tags: ['goats', 'milk-processing', 'cooperative', 'women', 'value-addition'],
    collection: 'success-stories',
    status: 'approved',
    uploadedBy: 'Rider Lesego',
    uploadCode: 'DEMO2024',
    uploadedAt: '2024-03-10T14:10:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-03-11T09:30:00Z',
    views: 112,
    likes: 41,
    shares: 16
  },
  {
    id: 'media_12',
    filename: 'market-day-12.jpg',
    originalName: 'Livestock Market Day',
    path: '/uploads/media/market-day-12.jpg',
    url: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=800&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=400&q=80',
    size: 2543000,
    mimetype: 'image/jpeg',
    title: 'Livestock Market Day',
    description: 'Weekly livestock market where farmers buy and sell. FarmAID market price feature helps farmers get fair prices.',
    tags: ['market', 'trading', 'cattle', 'goats', 'prices'],
    collection: 'field-reports',
    status: 'approved',
    uploadedBy: 'Field Agent Oaitse',
    uploadCode: 'FARM2024',
    uploadedAt: '2024-03-15T07:30:00Z',
    approvedBy: 'admin_1',
    approvedAt: '2024-03-15T14:00:00Z',
    views: 98,
    likes: 35,
    shares: 9
  }
];

// Initialize store
demoMedia.forEach(media => galleryMediaStore.set(media.id, media));

/**
 * Get public gallery/collection items
 */
exports.getGallery = asyncHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 12, 
    collection, 
    type, 
    search, 
    status = 'approved' 
  } = req.query;

  // Filter media
  let filteredMedia = Array.from(galleryMediaStore.values());

  // Only show approved items by default for public gallery
  if (status) {
    filteredMedia = filteredMedia.filter(m => m.status === status);
  }

  if (collection) {
    filteredMedia = filteredMedia.filter(m => m.collection === collection);
  }

  if (type) {
    filteredMedia = filteredMedia.filter(m => 
      m.tags.includes(type) || 
      m.title.toLowerCase().includes(type.toLowerCase()) ||
      m.description.toLowerCase().includes(type.toLowerCase())
    );
  }

  if (search) {
    const s = search.toLowerCase();
    filteredMedia = filteredMedia.filter(m => 
      m.title.toLowerCase().includes(s) ||
      m.description.toLowerCase().includes(s) ||
      m.tags.some(t => t.toLowerCase().includes(s)) ||
      (m.location && m.location.toLowerCase().includes(s))
    );
  }

  // Sort by upload date (newest first)
  filteredMedia.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));

  // Pagination
  const start = (page - 1) * limit;
  const paginatedMedia = filteredMedia.slice(start, start + parseInt(limit));

  res.json({
    success: true,
    data: paginatedMedia,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: filteredMedia.length,
      pages: Math.ceil(filteredMedia.length / limit)
    }
  });
});

/**
 * Get available collections
 */
exports.getCollections = asyncHandler(async (req, res) => {
  const collections = [
    {
      id: 'our-collection',
      name: 'Our Collection',
      description: 'Community photos from farms across Botswana',
      coverImage: 'https://images.unsplash.com/photo-1500595046743-cd271d694d30?w=800&q=80',
      count: Array.from(galleryMediaStore.values()).filter(m => m.collection === 'our-collection' && m.status === 'approved').length
    },
    {
      id: 'success-stories',
      name: 'Success Stories',
      description: 'Inspiring farming success stories and achievements',
      coverImage: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=800&q=80',
      count: Array.from(galleryMediaStore.values()).filter(m => m.collection === 'success-stories' && m.status === 'approved').length
    },
    {
      id: 'field-reports',
      name: 'Field Reports',
      description: 'Real-time field reports and on-the-ground updates',
      coverImage: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=800&q=80',
      count: Array.from(galleryMediaStore.values()).filter(m => m.collection === 'field-reports' && m.status === 'approved').length
    }
  ];

  res.json({
    success: true,
    data: collections
  });
});

/**
 * Get single gallery item
 */
exports.getGalleryItem = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const media = galleryMediaStore.get(id);

  if (!media) {
    throw new AppError('Gallery item not found', 404, ERROR_CODES.MEDIA_NOT_FOUND);
  }

  // Only show approved items publicly
  if (media.status !== 'approved') {
    throw new AppError('Gallery item not found', 404, ERROR_CODES.MEDIA_NOT_FOUND);
  }

  res.json({
    success: true,
    data: media
  });
});

/**
 * Increment view count
 */
exports.incrementViews = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const media = galleryMediaStore.get(id);

  if (!media) {
    throw new AppError('Gallery item not found', 404, ERROR_CODES.MEDIA_NOT_FOUND);
  }

  media.views = (media.views || 0) + 1;
  galleryMediaStore.set(id, media);

  res.json({
    success: true,
    data: { views: media.views }
  });
});

/**
 * Like a gallery item
 */
exports.likeItem = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const media = galleryMediaStore.get(id);

  if (!media) {
    throw new AppError('Gallery item not found', 404, ERROR_CODES.MEDIA_NOT_FOUND);
  }

  media.likes = (media.likes || 0) + 1;
  galleryMediaStore.set(id, media);

  res.json({
    success: true,
    data: { likes: media.likes }
  });
});

/**
 * Share a gallery item
 */
exports.shareItem = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const media = galleryMediaStore.get(id);

  if (!media) {
    throw new AppError('Gallery item not found', 404, ERROR_CODES.MEDIA_NOT_FOUND);
  }

  media.shares = (media.shares || 0) + 1;
  galleryMediaStore.set(id, media);

  res.json({
    success: true,
    data: { shares: media.shares }
  });
});

// Export store for admin controller to access
module.exports.galleryMediaStore = galleryMediaStore;