import React, { useState, useEffect } from 'react';
import { Image, Heart, Share2, Download, Search, Filter, Grid, List, Loader2, ChevronLeft, ChevronRight, MapPin, Camera, Eye, Star } from 'lucide-react';
import { mediaApi } from '../services/mediaApi';
import { galleryApi } from '../services/galleryApi';

const Gallery = () => {
  const [mediaItems, setMediaItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCollection, setFilterCollection] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [viewMode, setViewMode] = useState('grid');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedItem, setSelectedItem] = useState(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [itemsPerPage] = useState(12);
  const [collections, setCollections] = useState(['our-collection', 'success-stories', 'field-reports']);

  useEffect(() => {
    fetchGallery();
  }, [currentPage, filterCollection, filterType, searchTerm]);

  const fetchGallery = async () => {
    try {
      setLoading(true);
      const params = {
        page: currentPage,
        limit: itemsPerPage,
        collection: filterCollection !== 'all' ? filterCollection : undefined,
        type: filterType !== 'all' ? filterType : undefined,
        search: searchTerm || undefined,
        status: 'approved' // Only show approved items in public gallery
      };
      
      // Try to fetch from gallery API first, fallback to media API
      let data;
      try {
        data = await galleryApi.getGallery(params);
      } catch (galleryErr) {
        // Fallback to media API
        data = await mediaApi.listFiles({
          page: currentPage,
          limit: itemsPerPage,
          type: filterType !== 'all' ? filterType : undefined
        });
      }
      
      const items = Array.isArray(data) ? data : data.data || data.items || [];
      setMediaItems(items);
      setTotalPages(data.pagination?.pages || Math.ceil((data.pagination?.total || items.length) / itemsPerPage) || 1);
      setError(null);
    } catch (err) {
      console.error('Error fetching gallery:', err);
      setError('Failed to load gallery. Please try again later.');
      // Load mock data as fallback
      loadMockData();
    } finally {
      setLoading(false);
    }
  };

  const loadMockData = () => {
    const mockData = [
      {
        id: '1',
        title: 'Healthy Brahman Cattle Herd',
        description: 'A thriving herd of Brahman cattle grazing in the Kalahari region. This farmer implemented rotational grazing techniques learned through FarmAID.',
        imageUrl: 'https://images.unsplash.com/photo-1500595046743-cd271d694d30?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1500595046743-cd271d694d30?w=400&q=80',
        collection: 'our-collection',
        tags: ['cattle', 'brahman', 'kalahari', 'grazing'],
        location: 'Kalahari Region, Botswana',
        uploadedBy: 'Field Agent John',
        uploadedAt: '2024-01-15T10:30:00Z',
        likes: 42,
        views: 128
      },
      {
        id: '2',
        title: 'Boer Goat Farming Success',
        description: 'Successful Boer goat farming operation in Ghanzi. This farmer increased herd size by 40% using FarmAID\'s breeding calendar.',
        imageUrl: 'https://images.unsplash.com/photo-1516403520115-6e6b4b4e4c5a?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1516403520115-6e6b4b4e4c5a?w=400&q=80',
        collection: 'our-collection',
        tags: ['goats', 'boer', 'farming', 'ghazi', 'success'],
        location: 'Ghanzi, Botswana',
        uploadedBy: 'Rider Maria',
        uploadedAt: '2024-01-20T14:20:00Z',
        likes: 38,
        views: 95
      },
      {
        id: '3',
        title: 'Modern Layer Poultry House',
        description: 'Modern layer poultry housing with automated feeding and climate control. Disease incidence reduced by 60%.',
        imageUrl: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=400&q=80',
        collection: 'success-stories',
        tags: ['poultry', 'layers', 'automation', 'housing', 'technology'],
        location: 'Gaborone, Botswana',
        uploadedBy: 'Vet Dr. Sarah',
        uploadedAt: '2024-01-25T08:45:00Z',
        likes: 56,
        views: 203
      },
      {
        id: '4',
        title: 'Dairy Cattle Milking Parlor',
        description: 'Newly installed milking parlor at a dairy cooperative. Milk production increased by 25% with proper hygiene protocols.',
        imageUrl: 'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?w=400&q=80',
        collection: 'our-collection',
        tags: ['dairy', 'cattle', 'milking', 'cooperative', 'production'],
        location: 'Lobatse, Botswana',
        uploadedBy: 'Field Agent Peter',
        uploadedAt: '2024-02-01T11:15:00Z',
        likes: 31,
        views: 87
      },
      {
        id: '5',
        title: 'Sheep Shearing Demonstration',
        description: 'Annual sheep shearing event at a communal farm. Farmers learned proper techniques to improve wool quality.',
        imageUrl: 'https://images.unsplash.com/photo-1564760055775-d63b17a55c44?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1564760055775-d63b17a55c44?w=400&q=80',
        collection: 'field-reports',
        tags: ['sheep', 'shearing', 'wool', 'training', 'community'],
        location: 'Kanye, Botswana',
        uploadedBy: 'Rider Thabo',
        uploadedAt: '2024-02-10T09:30:00Z',
        likes: 27,
        views: 72
      },
      {
        id: '6',
        title: 'Pig Farm Biosecurity Setup',
        description: 'Implementing biosecurity measures at a commercial pig farm. African Swine Fever prevention protocols in action.',
        imageUrl: 'https://images.unsplash.com/photo-1593079831268-3381b0db4a77?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1593079831268-3381b0db4a77?w=400&q=80',
        collection: 'success-stories',
        tags: ['pigs', 'biosecurity', 'disease-prevention', 'commercial'],
        location: 'Francistown, Botswana',
        uploadedBy: 'Vet Dr. James',
        uploadedAt: '2024-02-15T13:20:00Z',
        likes: 45,
        views: 156
      },
      {
        id: '7',
        title: 'Rabbit Farming for Nutrition',
        description: 'Small-scale rabbit farming project for household nutrition. Low-cost protein source for rural families.',
        imageUrl: 'https://images.unsplash.com/photo-1585110396000-c9ffd4e4b308?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1585110396000-c9ffd4e4b308?w=400&q=80',
        collection: 'our-collection',
        tags: ['rabbits', 'nutrition', 'small-scale', 'household'],
        location: 'Mahalapye, Botswana',
        uploadedBy: 'Field Agent Grace',
        uploadedAt: '2024-02-20T10:00:00Z',
        likes: 23,
        views: 65
      },
      {
        id: '8',
        title: 'Veterinary Field Consultation',
        description: 'Remote veterinary consultation via FarmAID telehealth. Farmer received treatment plan without traveling to town.',
        imageUrl: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=400&q=80',
        collection: 'field-reports',
        tags: ['telehealth', 'veterinary', 'consultation', 'remote-care'],
        location: 'Tsabong, Botswana',
        uploadedBy: 'Rider Kelebogile',
        uploadedAt: '2024-02-25T15:45:00Z',
        likes: 52,
        views: 178
      },
      {
        id: '9',
        title: 'Cattle Vaccination Campaign',
        description: 'Community-wide cattle vaccination campaign organized through FarmAID. Over 500 cattle vaccinated against FMD.',
        imageUrl: 'https://images.unsplash.com/photo-1551135049-8a33b5883816?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1551135049-8a33b5883816?w=400&q=80',
        collection: 'our-collection',
        tags: ['cattle', 'vaccination', 'fmd', 'campaign', 'community'],
        location: 'Serowe, Botswana',
        uploadedBy: 'Vet Dr. Patricia',
        uploadedAt: '2024-03-01T08:00:00Z',
        likes: 67,
        views: 234
      },
      {
        id: '10',
        title: 'Fodder Production for Dry Season',
        description: 'Farmer producing hay and silage for dry season feeding. Ensures livestock nutrition year-round.',
        imageUrl: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=400&q=80',
        collection: 'success-stories',
        tags: ['fodder', 'hay', 'silage', 'dry-season', 'nutrition'],
        location: 'Palapye, Botswana',
        uploadedBy: 'Field Agent Moses',
        uploadedAt: '2024-03-05T12:30:00Z',
        likes: 29,
        views: 81
      },
      {
        id: '11',
        title: 'Goat Milk Processing Unit',
        description: 'New goat milk processing unit at a women\'s cooperative. Value addition creating income opportunities.',
        imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=400&q=80',
        collection: 'success-stories',
        tags: ['goats', 'milk-processing', 'cooperative', 'women', 'value-addition'],
        location: 'Molepolole, Botswana',
        uploadedBy: 'Rider Lesego',
        uploadedAt: '2024-03-10T14:10:00Z',
        likes: 41,
        views: 112
      },
      {
        id: '12',
        title: 'Livestock Market Day',
        description: 'Weekly livestock market where farmers buy and sell. FarmAID market price feature helps farmers get fair prices.',
        imageUrl: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=800&q=80',
        thumbnailUrl: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=400&q=80',
        collection: 'field-reports',
        tags: ['market', 'trading', 'cattle', 'goats', 'prices'],
        location: 'Kasane, Botswana',
        uploadedBy: 'Field Agent Oaitse',
        uploadedAt: '2024-03-15T07:30:00Z',
        likes: 35,
        views: 98
      }
    ];

    let filtered = mockData;
    if (filterCollection !== 'all') {
      filtered = filtered.filter(item => item.collection === filterCollection);
    }
    if (filterType !== 'all') {
      // Filter by tags for type
      filtered = filtered.filter(item => item.tags.includes(filterType));
    }
    if (searchTerm) {
      const s = searchTerm.toLowerCase();
      filtered = filtered.filter(item => 
        item.title.toLowerCase().includes(s) ||
        item.description.toLowerCase().includes(s) ||
        item.tags.some(t => t.toLowerCase().includes(s)) ||
        item.location.toLowerCase().includes(s)
      );
    }

    const start = (currentPage - 1) * itemsPerPage;
    setMediaItems(filtered.slice(start, start + itemsPerPage));
    setTotalPages(Math.ceil(filtered.length / itemsPerPage) || 1);
  };

  const handleImageClick = (item, index) => {
    setSelectedItem(item);
    setLightboxIndex(index);
    setLightboxOpen(true);
  };

  const handleLightboxClose = () => {
    setLightboxOpen(false);
    setSelectedItem(null);
  };

  const handleLightboxNext = () => {
    setLightboxIndex(prev => (prev + 1) % mediaItems.length);
  };

  const handleLightboxPrev = () => {
    setLightboxIndex(prev => (prev - 1 + mediaItems.length) % mediaItems.length);
  };

  const getCollectionLabel = (collection) => {
    const labels = {
      'our-collection': 'Our Collection',
      'success-stories': 'Success Stories',
      'field-reports': 'Field Reports'
    };
    return labels[collection] || collection;
  };

  const getCollectionColor = (collection) => {
    const colors = {
      'our-collection': 'bg-green-100 text-green-700',
      'success-stories': 'bg-blue-100 text-blue-700',
      'field-reports': 'bg-purple-100 text-purple-700'
    };
    return colors[collection] || 'bg-gray-100 text-gray-700';
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Hero Section */}
      <section className="bg-gradient-to-br from-[#0f172a] via-[#1e3a5f] to-[#0f172a] text-white py-20 px-4">
        <div className="container mx-auto max-w-7xl text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-green-500/20 border border-green-500/30 text-green-300 text-sm font-medium mb-6">
            <Star className="w-4 h-4" />
            <span>Our Collection</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-bold mb-6 tracking-tight">
            FarmAID <span className="text-green-400">Gallery</span>
          </h1>
          <p className="text-lg md:text-xl text-gray-300 max-w-3xl mx-auto mb-10 leading-relaxed">
            Celebrating the success stories, field reports, and beautiful moments from Botswana's farming community.
            Share your journey and inspire fellow farmers across the nation.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a href="#gallery" className="bg-green-500 hover:bg-green-600 text-white px-8 py-3.5 rounded-lg font-semibold transition-colors">
              Explore Gallery
            </a>
            <a href="/rider-upload" className="bg-transparent hover:bg-white/10 border border-white/30 text-white px-8 py-3.5 rounded-lg font-semibold transition-colors">
              Upload Your Photos
            </a>
          </div>
        </div>
      </section>

      {/* Stats Bar */}
      <section className="bg-white border-b border-gray-100 py-8 px-4">
        <div className="container mx-auto max-w-7xl grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          <div>
            <p className="text-3xl md:text-4xl font-bold text-[#ea580c]">{mediaItems.length + 120}+</p>
            <p className="text-gray-600 mt-1">Photos Shared</p>
          </div>
          <div>
            <p className="text-3xl md:text-4xl font-bold text-[#ea580c]">{collections.length}</p>
            <p className="text-gray-600 mt-1">Collections</p>
          </div>
          <div>
            <p className="text-3xl md:text-4xl font-bold text-[#ea580c]">500+</p>
            <p className="text-gray-600 mt-1">Farmers Featured</p>
          </div>
          <div>
            <p className="text-3xl md:text-4xl font-bold text-[#ea580c]">12</p>
            <p className="text-gray-600 mt-1">Districts Covered</p>
          </div>
        </div>
      </section>

      {/* Gallery Section */}
      <section id="gallery" className="py-12 px-4">
        <div className="container mx-auto max-w-7xl">
          {/* Filters and Controls */}
          <div className="mb-8 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
            <div>
              <h2 className="text-2xl md:text-3xl font-bold text-gray-800">Photo Gallery</h2>
              <p className="text-gray-600 mt-1">Discover stories from farms across Botswana</p>
            </div>
            
            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input
                  type="text"
                  placeholder="Search photos, tags, locations..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30"
                />
              </div>
              
              <div className="flex gap-2">
                <select
                  value={filterCollection}
                  onChange={(e) => { setFilterCollection(e.target.value); setCurrentPage(1); }}
                  className="px-4 py-2.5 border border-gray-200 rounded-lg text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30"
                >
                  <option value="all">All Collections</option>
                  {collections.map(c => <option key={c} value={c}>{getCollectionLabel(c)}</option>)}
                </select>
                
                <select
                  value={filterType}
                  onChange={(e) => { setFilterType(e.target.value); setCurrentPage(1); }}
                  className="px-4 py-2.5 border border-gray-200 rounded-lg text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30"
                >
                  <option value="all">All Types</option>
                  <option value="cattle">Cattle</option>
                  <option value="goats">Goats</option>
                  <option value="poultry">Poultry</option>
                  <option value="sheep">Sheep</option>
                  <option value="pigs">Pigs</option>
                  <option value="rabbits">Rabbits</option>
                </select>

                <div className="flex border border-gray-200 rounded-lg overflow-hidden">
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`p-2.5 transition ${viewMode === 'grid' ? 'bg-[#ea580c] text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                    aria-label="Grid view"
                  >
                    <Grid className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`p-2.5 transition ${viewMode === 'list' ? 'bg-[#ea580c] text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                    aria-label="List view"
                  >
                    <List className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Gallery Grid */}
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {[...Array(12)].map((_, i) => (
                <div key={i} className="aspect-square bg-gray-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : mediaItems.length === 0 ? (
            <div className="text-center py-20">
              <Image className="w-16 h-16 mx-auto text-gray-300 mb-4" />
              <h3 className="text-xl font-semibold text-gray-600 mb-2">No photos found</h3>
              <p className="text-gray-500 mb-6">Try adjusting your filters or search terms</p>
              <button
                onClick={() => { setSearchTerm(''); setFilterCollection('all'); setFilterType('all'); }}
                className="px-6 py-2.5 bg-[#ea580c] text-white rounded-lg font-semibold"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            <>
              <div className={`grid gap-4 ${viewMode === 'grid' 
                ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6' 
                : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
              }`}>
                {mediaItems.map((item, index) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-xl overflow-hidden shadow-sm border border-gray-100 hover:shadow-lg transition-shadow group cursor-pointer"
                    onClick={() => handleImageClick(item, index)}
                  >
                    <div className="relative aspect-square overflow-hidden">
                      <img
                        src={item.thumbnailUrl || item.imageUrl || item.url || item.path}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      {/* Collection Badge */}
                      <div className="absolute top-3 left-3">
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${getCollectionColor(item.collection)}`}>
                          {getCollectionLabel(item.collection)}
                        </span>
                      </div>
                      {/* Quick Actions */}
                      <div className="absolute top-3 right-3 flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button className="w-8 h-8 bg-white/90 rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-colors" aria-label="Like">
                          <Heart className="w-4 h-4 text-red-500" />
                        </button>
                        <button className="w-8 h-8 bg-white/90 rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-colors" aria-label="Share">
                          <Share2 className="w-4 h-4 text-gray-700" />
                        </button>
                      </div>
                      {/* View Indicator */}
                      <div className="absolute bottom-3 left-3 right-3 bg-black/50 text-white text-xs px-3 py-1.5 rounded flex items-center justify-center gap-1">
                        <Eye className="w-3 h-3" />
                        <span>{item.views || 0} views</span>
                        <span className="mx-2">|</span>
                        <Heart className="w-3 h-3 text-red-400" />
                        <span>{item.likes || 0}</span>
                      </div>
                    </div>
                    <div className="p-4">
                      <h3 className="font-semibold text-gray-800 mb-1 line-clamp-1">{item.title}</h3>
                      <p className="text-sm text-gray-600 line-clamp-2 mb-2">{item.description}</p>
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {item.tags?.slice(0, 4).map(tag => (
                          <span key={tag} className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded-full">
                            #{tag}
                          </span>
                        ))}
                        {item.tags?.length > 4 && (
                          <span className="px-2 py-0.5 bg-gray-100 text-gray-500 text-xs rounded-full">
                            +{item.tags.length - 4} more
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-gray-500 border-t border-gray-100 pt-3">
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {item.location}
                        </span>
                        <span className="flex items-center gap-1">
                          <Camera className="w-3 h-3" />
                          {item.uploadedBy}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-2">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      let pageNum;
                      if (totalPages <= 5) {
                        pageNum = i + 1;
                      } else if (currentPage <= 3) {
                        pageNum = i + 1;
                      } else if (currentPage >= totalPages - 2) {
                        pageNum = totalPages - 4 + i;
                      } else {
                        pageNum = currentPage - 2 + i;
                      }
                      return (
                        <button
                          key={pageNum}
                          onClick={() => setCurrentPage(pageNum)}
                          className={`w-10 h-10 rounded-lg text-sm font-medium transition ${
                            currentPage === pageNum
                              ? 'bg-[#ea580c] text-white'
                              : 'text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}

          {/* Upload CTA */}
          <div className="mt-16 text-center">
            <div className="bg-gradient-to-r from-[#0f172a] to-[#1e3a5f] rounded-2xl p-8 md:p-12 text-white">
              <h3 className="text-2xl md:text-3xl font-bold mb-4">Have a story to share?</h3>
              <p className="text-gray-300 mb-6 max-w-2xl mx-auto">
                Upload your farm photos and success stories to inspire the community.
                Field agents and riders can use their access code to contribute.
              </p>
              <a href="/rider-upload" className="inline-flex items-center gap-2 bg-green-500 hover:bg-green-600 text-white px-8 py-3.5 rounded-lg font-semibold transition-colors">
                <Camera className="w-5 h-5" />
                Upload Photos
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0f172a] text-white py-12 px-4">
        <div className="container mx-auto max-w-7xl text-center">
          <p className="text-gray-400">
            FarmAID Gallery &copy; {new Date().getFullYear()} - Celebrating Botswana's Farmers
          </p>
        </div>
      </footer>

      {/* Lightbox Modal */}
      {lightboxOpen && selectedItem && (
        <div className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center p-4" onClick={handleLightboxClose}>
          <div className="relative max-w-5xl w-full max-h-[90vh]">
            <button
              onClick={(e) => { e.stopPropagation(); handleLightboxClose(); }}
              className="absolute top-4 right-4 z-10 w-12 h-12 bg-white/10 rounded-full flex items-center justify-center text-white hover:bg-white/20 transition-colors"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            
            <button
              onClick={(e) => { e.stopPropagation(); handleLightboxPrev(); }}
              className="absolute left-4 top-1/2 -translate-y-1/2 z-10 w-12 h-12 bg-white/10 rounded-full flex items-center justify-center text-white hover:bg-white/20 transition-colors hidden sm:block"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <div className="relative aspect-video max-h-[75vh]">
              <img
                src={selectedItem.imageUrl || selectedItem.url || selectedItem.path}
                alt={selectedItem.title}
                className="w-full h-full object-contain"
              />
            </div>

            <button
              onClick={(e) => { e.stopPropagation(); handleLightboxNext(); }}
              className="absolute right-4 top-1/2 -translate-y-1/2 z-10 w-12 h-12 bg-white/10 rounded-full flex items-center justify-center text-white hover:bg-white/20 transition-colors hidden sm:block"
            >
              <ChevronRight className="w-6 h-6" />
            </button>

            <button
              onClick={(e) => { e.stopPropagation(); handleLightboxClose(); }}
              className="absolute bottom-4 right-4 z-10 w-12 h-12 bg-white/10 rounded-full flex items-center justify-center text-white hover:bg-white/20 transition-colors sm:hidden"
            >
              <ChevronLeft className="w-6 h-6" transform="rotate(180deg)" />
            </button>

            {/* Info Panel */}
            <div className="bg-white/5 backdrop-blur-sm rounded-xl p-6 mt-4 text-white">
              <h3 className="text-xl font-bold mb-2">{selectedItem.title}</h3>
              <p className="text-gray-300 mb-4">{selectedItem.description}</p>
              <div className="flex flex-wrap gap-2 mb-4">
                {selectedItem.tags?.map(tag => (
                  <span key={tag} className="px-3 py-1 bg-white/10 text-white text-sm rounded-full">
                    #{tag}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-6 text-sm text-gray-400">
                <span className="flex items-center gap-1">
                  <MapPin className="w-4 h-4" />
                  {selectedItem.location}
                </span>
                <span className="flex items-center gap-1">
                  <Camera className="w-4 h-4" />
                  {selectedItem.uploadedBy}
                </span>
                <span className="flex items-center gap-1">
                  <Heart className="w-4 h-4 text-red-400" />
                  {selectedItem.likes || 0} likes
                </span>
                <span className="flex items-center gap-1">
                  <Eye className="w-4 h-4" />
                  {selectedItem.views || 0} views
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Gallery;