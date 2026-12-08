import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Camera, Upload, CheckCircle, AlertCircle, X, 
  Image, Loader2, Eye, Trash2, Settings, 
  Shield, Key, ArrowLeft, Globe, MapPin
} from 'lucide-react';
import { galleryApi } from '../services/galleryApi';
import { riderApi } from '../services/riderApi';

const RiderUpload = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState('verify'); // verify, upload, success
  const [accessCode, setAccessCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState(null);
  const [codeData, setCodeData] = useState(null);
  
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({});
  const [uploadResults, setUploadResults] = useState([]);
  const [uploadError, setUploadError] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    location: '',
    tags: '',
    collection: 'our-collection'
  });
  
  const [showPreview, setShowPreview] = useState(null);

  const maxFiles = 10;
  const maxFileSize = 10 * 1024 * 1024; // 10MB
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];

  // Generate previews when files are selected
  useEffect(() => {
    const newPreviews = [];
    selectedFiles.forEach(file => {
      if (allowedTypes.includes(file.type) && file.size <= maxFileSize) {
        const reader = new FileReader();
        reader.onloadend = () => {
          newPreviews.push({
            file,
            preview: reader.result,
            id: `${file.name}-${file.size}-${file.lastModified}`
          });
          setPreviews([...previews, ...newPreviews]);
        };
        reader.readAsDataURL(file);
      }
    });
  }, [selectedFiles]);

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    const validFiles = files.filter(file => {
      if (!allowedTypes.includes(file.type)) {
        setUploadError(`${file.name}: Only JPEG, PNG, WebP, and HEIC images are allowed`);
        return false;
      }
      if (file.size > maxFileSize) {
        setUploadError(`${file.name}: File size must be less than 10MB`);
        return false;
      }
      if (previews.length + selectedFiles.length >= maxFiles) {
        setUploadError(`Maximum ${maxFiles} files allowed`);
        return false;
      }
      return true;
    });
    
    setSelectedFiles([...selectedFiles, ...validFiles]);
    setUploadError(null);
    e.target.value = '';
  };

  const removeFile = (id) => {
    setSelectedFiles(selectedFiles.filter(f => `${f.name}-${f.size}-${f.lastModified}` !== id));
    setPreviews(previews.filter(p => p.id !== id));
    setUploadProgress(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const verifyCode = async () => {
    if (!accessCode.trim()) {
      setVerifyError('Please enter an access code');
      return;
    }

    setVerifying(true);
    setVerifyError(null);

    try {
      const data = await riderApi.verifyCode(accessCode.trim().toUpperCase());
      
      if (data.valid) {
        setCodeData(data);
        setStep('upload');
      } else {
        setVerifyError(data.message || 'Invalid or expired access code');
      }
    } catch (err) {
      console.error('Code verification error:', err);
      setVerifyError('Failed to verify code. Please check your connection and try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleUpload = async () => {
    if (previews.length === 0) {
      setUploadError('Please select at least one photo to upload');
      return;
    }

    if (!formData.title.trim()) {
      setUploadError('Please enter a title for your upload');
      return;
    }

    setUploading(true);
    setUploadError(null);
    const results = [];

    try {
      for (const preview of previews) {
        const fileId = preview.id;
        setUploadProgress(prev => ({ ...prev, [fileId]: 0 }));

        const uploadFormData = new FormData();
        uploadFormData.append('file', preview.file);
        uploadFormData.append('code', accessCode.trim().toUpperCase());
        uploadFormData.append('title', formData.title);
        uploadFormData.append('description', formData.description);
        uploadFormData.append('location', formData.location);
        uploadFormData.append('tags', formData.tags);
        uploadFormData.append('collection', formData.collection);

        // Simulate progress
        const progressInterval = setInterval(() => {
          setUploadProgress(prev => {
            const current = prev[fileId] || 0;
            if (current >= 90) {
              clearInterval(progressInterval);
              return prev;
            }
            return { ...prev, [fileId]: current + Math.random() * 15 };
          });
        }, 200);

        try {
          const result = await riderApi.uploadPhotos(uploadFormData);
          clearInterval(progressInterval);
          setUploadProgress(prev => ({ ...prev, [fileId]: 100 }));
          results.push({ ...result, fileName: preview.file.name, preview: preview.preview });
        } catch (err) {
          clearInterval(progressInterval);
          throw new Error(`${preview.file.name}: ${err.message}`);
        }
      }

      setUploadResults(results);
      setStep('success');
      
      // Reset form
      setSelectedFiles([]);
      setPreviews([]);
      setFormData({ title: '', description: '', location: '', tags: '', collection: 'our-collection' });
    } catch (err) {
      console.error('Upload error:', err);
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const resetUpload = () => {
    setStep('verify');
    setAccessCode('');
    setCodeData(null);
    setSelectedFiles([]);
    setPreviews([]);
    setUploadResults([]);
    setUploadProgress({});
    setFormData({ title: '', description: '', location: '', tags: '', collection: 'our-collection' });
    setVerifyError(null);
    setUploadError(null);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      const event = { target: { files }, preventDefault: () => {} };
      handleFileSelect(event);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="container mx-auto max-w-4xl px-4 py-4">
          <div className="flex items-center justify-between">
            <button 
              onClick={() => navigate('/gallery')}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="font-medium">Back to Gallery</span>
            </button>
            <div className="flex items-center gap-4">
              {step !== 'verify' && (
                <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-green-50 text-green-700 rounded-lg text-sm font-medium">
                  <Shield className="w-4 h-4" />
                  <span>Verified: {codeData?.code}</span>
                  {codeData?.uploadsRemaining !== undefined && (
                    <>
                      <span className="px-2 py-0.5 bg-green-100 rounded text-xs">
                        {codeData.uploadsRemaining}/{codeData.maxUploads} uploads left
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-4xl px-4 py-8">
        {/* Progress Steps */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            {['verify', 'upload', 'success'].map((s, i) => (
              <React.Fragment key={s}>
                <div className={`flex flex-col items-center ${i < 2 ? 'flex-1' : ''}`}>
                  <div className={`relative flex items-center justify-center w-10 h-10 rounded-full border-2 transition-all ${
                    ['verify', 'upload', 'success'].indexOf(step) >= i 
                      ? 'bg-[#ea580c] border-[#ea580c] text-white' 
                      : 'bg-white border-gray-300 text-gray-400'
                  }`}>
                    {['verify', 'upload', 'success'].indexOf(step) > i ? (
                      <CheckCircle className="w-6 h-6" />
                    ) : (
                      <span className="font-bold text-lg">{i + 1}</span>
                    )}
                  </div>
                  <span className={`mt-2 text-sm font-medium ${['verify', 'upload', 'success'].indexOf(step) >= i ? 'text-[#ea580c]' : 'text-gray-500'}`}>
                    {s === 'verify' ? 'Verify Code' : s === 'upload' ? 'Upload Photos' : 'Complete'}
                  </span>
                </div>
                {i < 2 && (
                  <div className={`hidden md:block flex-1 h-1 mx-2 ${['verify', 'upload', 'success'].indexOf(step) > i ? 'bg-[#ea580c]' : 'bg-gray-300'}`} />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Step 1: Verify Access Code */}
        {step === 'verify' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-[#ea580c]/10 rounded-2xl mb-6">
                <Key className="w-8 h-8 text-[#ea580c]" />
              </div>
              <h1 className="text-3xl font-bold text-gray-800 mb-2">Enter Access Code</h1>
              <p className="text-gray-600 max-w-md mx-auto">
                Field agents and riders can upload photos to the FarmAID gallery using their unique access code.
                Contact your administrator if you need a code.
              </p>
            </div>

            <div className="max-w-md mx-auto">
              <div className="relative">
                <input
                  type="text"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && verifyCode()}
                  placeholder="Enter your access code"
                  className="w-full px-6 py-4 text-center text-2xl font-mono tracking-widest border-2 border-gray-200 rounded-xl focus:outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ea580c]/20"
                  maxLength={12}
                  autoFocus
                  disabled={verifying}
                />
                {verifying && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/80 rounded-xl">
                    <Loader2 className="w-8 h-8 text-[#ea580c] animate-spin" />
                  </div>
                )}
              </div>

              {verifyError && (
                <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-3">
                  <AlertCircle className="w-5 h-5 flex-shrink-0" />
                  <span>{verifyError}</span>
                </div>
              )}

              <button
                onClick={verifyCode}
                disabled={verifying || !accessCode.trim()}
                className="mt-6 w-full py-4 bg-[#ea580c] hover:bg-[#c2410a] text-white font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {verifying ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <Shield className="w-5 h-5" />
                    Verify & Continue
                  </>
                )}
              </button>

              <div className="mt-8 p-4 bg-gray-50 rounded-xl">
                <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                  <Settings className="w-5 h-5 text-[#ea580c]" />
                  How it works
                </h3>
                <ul className="space-y-2 text-sm text-gray-600">
                  <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">1</span>Enter your 6-8 character access code</li>
                  <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">2</span>Select up to 10 photos (max 10MB each)</li>
                  <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">3</span>Add title, description, location & tags</li>
                  <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">4</span>Submit for admin review & publication</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Upload Photos */}
        {step === 'upload' && (
          <div className="space-y-6">
            {/* Code Info Banner */}
            <div className="bg-green-50 border border-green-200 rounded-xl p-4">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center">
                    <Shield className="w-5 h-5 text-green-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-green-800">Code Verified: <span className="font-mono">{codeData?.code}</span></p>
                    <p className="text-sm text-green-600">{codeData?.description || 'Field agent upload access'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-sm text-green-700">
                  {codeData?.uploadsRemaining !== undefined && (
                    <span className="px-3 py-1 bg-green-100 rounded-lg font-medium">
                      {codeData.uploadsRemaining} of {codeData.maxUploads} uploads remaining
                    </span>
                  )}
                  {codeData?.allowedCollections && (
                    <span className="px-3 py-1 bg-green-100 rounded-lg font-medium">
                      Collections: {codeData.allowedCollections.join(', ')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Upload Zone */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
              <div 
                className={`border-2 border-dashed rounded-xl p-8 transition-all ${
                  previews.length > 0 ? 'border-[#ea580c] bg-[#ea580c]/5' : 'border-gray-200 hover:border-[#ea580c]/50'
                }`}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
              >
                <input
                  type="file"
                  id="file-upload"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/heic"
                  onChange={handleFileSelect}
                  className="hidden"
                  disabled={uploading}
                />

                {previews.length === 0 ? (
                  <div className="text-center">
                    <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-2xl mb-4">
                      <Camera className="w-8 h-8 text-gray-400" />
                    </div>
                    <h3 className="text-xl font-semibold text-gray-800 mb-2">Drag & drop photos here</h3>
                    <p className="text-gray-600 mb-6">or click to browse</p>
                    <label htmlFor="file-upload" className="inline-flex items-center gap-2 px-6 py-3 bg-[#ea580c] text-white rounded-lg font-semibold cursor-pointer hover:bg-[#c2410a] transition-colors">
                      <Upload className="w-5 h-5" />
                      Select Photos
                    </label>
                    <p className="mt-4 text-sm text-gray-500">
                      Up to {maxFiles} photos • JPEG, PNG, WebP, HEIC • Max 10MB each
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-semibold text-gray-800">
                        {previews.length} photo{previews.length !== 1 ? 's' : ''} selected
                      </h3>
                      <label htmlFor="file-upload" className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-medium cursor-pointer hover:bg-gray-200 transition-colors text-sm">
                        <Upload className="w-4 h-4 inline mr-1" />
                        Add More
                      </label>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                      {previews.map(preview => (
                        <div key={preview.id} className="relative aspect-square group">
                          <div className="relative w-full h-full rounded-lg overflow-hidden bg-gray-100">
                            <img
                              src={preview.preview}
                              alt={preview.file.name}
                              className="w-full h-full object-cover"
                            />
                            {uploadProgress[preview.id] !== undefined && (
                              <div className="absolute bottom-0 left-0 right-0 h-2 bg-gray-900/50">
                                <div 
                                  className="h-full bg-[#ea580c] transition-all duration-300"
                                  style={{ width: `${Math.min(uploadProgress[preview.id], 100)}%` }}
                                />
                              </div>
                            )}
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); removeFile(preview.id); }}
                            className="absolute -top-2 -right-2 w-7 h-7 bg-red-500 text-white rounded-full flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                            disabled={uploading}
                          >
                            <X className="w-4 h-4" />
                          </button>
                          <div className="absolute bottom-2 left-2 right-2 text-xs text-white bg-black/50 px-2 py-1 rounded truncate">
                            {formatFileSize(preview.file.size)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Upload Form */}
              {previews.length > 0 && (
                <div className="mt-8 space-y-6">
                  <div className="border-t border-gray-100 pt-6">
                    <h3 className="text-lg font-semibold text-gray-800 mb-4">Photo Details</h3>
                    
                    <div className="space-y-4">
                      <div>
                        <label htmlFor="title" className="block text-sm font-semibold text-gray-700 mb-2">
                          Title <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          id="title"
                          value={formData.title}
                          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                          placeholder="e.g., Healthy Brahman Herd in Kalahari"
                          className="w-full px-4 py-3 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30"
                          maxLength={100}
                        />
                      </div>

                      <div>
                        <label htmlFor="description" className="block text-sm font-semibold text-gray-700 mb-2">
                          Description
                        </label>
                        <textarea
                          id="description"
                          value={formData.description}
                          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                          placeholder="Describe what's in the photo, farming practices shown, achievements, etc."
                          rows="3"
                          className="w-full px-4 py-3 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30"
                          maxLength={500}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="location" className="block text-sm font-semibold text-gray-700 mb-2">
                            Location
                          </label>
                          <input
                            type="text"
                            id="location"
                            value={formData.location}
                            onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                            placeholder="e.g., Ghanzi, Botswana"
                            className="w-full px-4 py-3 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30"
                          />
                        </div>

                        <div>
                          <label htmlFor="collection" className="block text-sm font-semibold text-gray-700 mb-2">
                            Collection
                          </label>
                          <select
                            id="collection"
                            value={formData.collection}
                            onChange={(e) => setFormData({ ...formData, collection: e.target.value })}
                            className="w-full px-4 py-3 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30 cursor-pointer"
                            disabled={codeData?.allowedCollections && !codeData.allowedCollections.includes(formData.collection)}
                          >
                            <option value="our-collection">Our Collection</option>
                            <option value="success-stories">Success Stories</option>
                            <option value="field-reports">Field Reports</option>
                          </select>
                          {codeData?.allowedCollections && !codeData.allowedCollections.includes(formData.collection) && (
                            <p className="mt-1 text-xs text-red-500">This code only allows: {codeData.allowedCollections.join(', ')}</p>
                          )}
                        </div>
                      </div>

                      <div>
                        <label htmlFor="tags" className="block text-sm font-semibold text-gray-700 mb-2">
                          Tags (comma separated)
                        </label>
                        <input
                          type="text"
                          id="tags"
                          value={formData.tags}
                          onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                          placeholder="cattle, brahman, grazing, kalahari, success"
                          className="w-full px-4 py-3 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30"
                        />
                        <p className="mt-1 text-xs text-gray-500">Use relevant tags to help others find your photos (e.g., livestock type, location, practice)</p>
                      </div>
                    </div>
                  </div>

                  {/* Error Message */}
                  {uploadError && (
                    <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                      <span>{uploadError}</span>
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    onClick={handleUpload}
                    disabled={uploading || !formData.title.trim()}
                    className="w-full py-4 bg-[#ea580c] hover:bg-[#c2410a] text-white font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-lg"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="w-6 h-6 animate-spin" />
                        Uploading {previews.length} photo{previews.length !== 1 ? 's' : ''}...
                      </>
                    ) : (
                      <>
                        <Upload className="w-6 h-6" />
                        Submit for Review
                      </>
                    )}
                  </button>

                  <p className="text-center text-sm text-gray-500 mt-4">
                    Photos will be reviewed by an admin before appearing in the public gallery.
                    You'll be notified once they're approved.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 3: Success */}
        {step === 'success' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center">
            <div className="inline-flex items-center justify-center w-20 h-20 bg-green-100 rounded-2xl mb-6">
              <CheckCircle className="w-10 h-10 text-green-600" />
            </div>
            <h1 className="text-3xl font-bold text-gray-800 mb-2">Upload Successful!</h1>
            <p className="text-gray-600 mb-8 max-w-md mx-auto">
              {uploadResults.length} photo{uploadResults.length !== 1 ? 's' : ''} submitted for review.
              They will appear in the gallery once approved by an admin.
            </p>

            <div className="mb-8">
              <h3 className="font-semibold text-gray-800 mb-4">Uploaded Photos</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-w-3xl mx-auto">
                {uploadResults.map((result, index) => (
                  <div key={index} className="relative aspect-square rounded-lg overflow-hidden bg-gray-100">
                    <img
                      src={result.preview}
                      alt={result.fileName}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-green-500/20 flex items-center justify-center">
                      <CheckCircle className="w-8 h-8 text-green-600" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <button
                onClick={resetUpload}
                className="px-8 py-4 bg-[#ea580c] hover:bg-[#c2410a] text-white font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <Camera className="w-5 h-5" />
                Upload More Photos
              </button>
              <a
                href="/gallery"
                onClick={(e) => { e.preventDefault(); navigate('/gallery'); }}
                className="px-8 py-4 border-2 border-gray-200 text-gray-700 font-semibold rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
              >
                <Globe className="w-5 h-5" />
                View Gallery
              </a>
            </div>

            <div className="mt-8 p-4 bg-gray-50 rounded-xl">
              <h3 className="font-semibold text-gray-800 mb-2">What happens next?</h3>
              <ul className="text-left text-sm text-gray-600 space-y-2 max-w-md mx-auto">
                <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">1</span>Admin reviews your photos (usually within 24 hours)</li>
                <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">2</span>Approved photos appear in the public gallery</li>
                <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">3</span>You'll receive a notification when published</li>
                <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-xs font-bold">4</span>Share your published photos with the community!</li>
              </ul>
            </div>
          </div>
        )}

        {/* Image Preview Modal */}
        {showPreview && (
          <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4" onClick={() => setShowPreview(null)}>
            <div className="relative max-w-4xl max-h-[90vh]">
              <button
                onClick={() => setShowPreview(null)}
                className="absolute top-4 right-4 z-10 w-12 h-12 bg-white/10 rounded-full flex items-center justify-center text-white hover:bg-white/20 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
              <img
                src={showPreview}
                alt="Preview"
                className="max-w-full max-h-[80vh] object-contain"
              />
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-[#0f172a] text-white py-8 px-4 mt-12">
        <div className="container mx-auto max-w-4xl text-center">
          <p className="text-gray-400 text-sm">
            FarmAID Rider Upload &copy; {new Date().getFullYear()} - Empowering Botswana's Field Agents
          </p>
        </div>
      </footer>
    </div>
  );
};

export default RiderUpload;