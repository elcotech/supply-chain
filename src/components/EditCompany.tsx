import React, { useState } from 'react';
import { Company, User } from '../types';
import { ETHIOPIAN_CITIES } from '../constants';
import { isGenericCoordinate } from '../utils';
import { hashPassword } from '../lib/password';
import MapPicker from './MapPicker';

interface EditCompanyProps {
  company: Company;
  user: User;
  onSave: (company: Company, user: User) => void;
  onClose: () => void;
  /** Render inline (inside the My Business page) instead of as a modal. */
  embedded?: boolean;
  /** Create mode asks for the login credentials of a brand-new supplier. */
  mode?: 'create' | 'edit';
}

const MAX_LOGO_BYTES = 1.5 * 1024 * 1024; // 1.5 MB

const EditCompany: React.FC<EditCompanyProps> = ({ company, user, onSave, onClose, embedded = false, mode = 'edit' }) => {
  const isCreate = mode === 'create';
  const [formData, setFormData] = useState({
    name: company.name || '',
    description: company.description || '',
    location: company.location || '',
    city: company.city || 'Addis Ababa',
    phone: user.phone || '',
    email: user.email || '',
    website: company.website || '',
    workingHours: company.workingHours || 'Mon-Fri 8:00 AM - 5:00 PM',
    tinNumber: company.tinNumber || '',
    businessLicense: company.businessLicense || '',
    vatNumber: company.vatNumber || '',
    tradeLicenseExpiry: company.tradeLicenseExpiry || '',
    lat: Number.isFinite(company.lat) ? company.lat : 9.032,
    lng: Number.isFinite(company.lng) ? company.lng : 38.7469,
    fullName: user.name || '',
    newPassword: '',
  });

  const [logo, setLogo] = useState<string>(company.logo || '');
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [mapAutoLocate, setMapAutoLocate] = useState(false);
  const [locationPinned, setLocationPinned] = useState(
    !isCreate && !isGenericCoordinate(company.lat, company.lng, company.location, company.city)
  );
  const [alert, setAlert] = useState<{ message: string; type: string } | null>(null);

  const flash = (message: string, type: string) => {
    setAlert({ message, type });
    setTimeout(() => setAlert(null), 3000);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      flash('Logo is larger than 1.5 MB - choose a smaller image.', 'danger');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogo(reader.result as string);
    reader.onerror = () => flash('Could not read that image, please try another.', 'danger');
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleLocationSelect = (lat: number, lng: number, address: string, city?: string) => {
    const shortAddress = address.split(',').slice(0, 2).join(',') || address;
    const matchedCity = city || ETHIOPIAN_CITIES.find(item => address.toLowerCase().includes(item.toLowerCase()));
    setFormData(prev => ({
      ...prev,
      lat,
      lng,
      location: shortAddress,
      city: matchedCity || prev.city
    }));
    setLocationPinned(true);
    setShowMapPicker(false);
    flash('Supplier location pinned on the map.', 'success');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!locationPinned) {
      flash('Pick the supplier location on the map before saving.', 'danger');
      setMapAutoLocate(false);
      setShowMapPicker(true);
      return;
    }

    const name = formData.name.trim();
    const email = formData.email.trim().toLowerCase();
    const password = formData.newPassword;

    if (isCreate) {
      if (!name) { flash('Enter the supplier or company name.', 'danger'); return; }
      if (!formData.fullName.trim()) { flash('Enter the contact person\'s full name.', 'danger'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { flash('Enter a valid supplier login e-mail.', 'danger'); return; }
      if (password.trim().length < 4) { flash('Set a password of at least 4 characters.', 'danger'); return; }
    } else if (password && password.trim().length < 4) {
      flash('The new password must be at least 4 characters.', 'danger');
      return;
    }

    const updatedCompany: Company = {
      ...company,
      name,
      description: formData.description,
      location: formData.location,
      city: formData.city,
      lat: formData.lat,
      lng: formData.lng,
      tinNumber: formData.tinNumber,
      businessLicense: formData.businessLicense,
      vatNumber: formData.vatNumber,
      tradeLicenseExpiry: formData.tradeLicenseExpiry,
      website: formData.website,
      workingHours: formData.workingHours,
      phone: formData.phone,
      email,
      logo: logo || undefined,
    };

    const updatedUser: User = {
      ...user,
      userType: 'company',
      name: formData.fullName.trim() || user.name,
      companyName: name,
      // Blank means "keep the current password" (create mode requires one above).
      // A new password is hashed before it ever reaches state or storage.
      password: password ? hashPassword(password) : user.password,
      phone: formData.phone,
      email,
      address: formData.location,
      city: formData.city,
      lat: formData.lat,
      lng: formData.lng,
    };

    onSave(updatedCompany, updatedUser);
  };

  const body = (
    <>
      {embedded ? (
        <h2 className="myb-form-title"> Business profile, location &amp; account</h2>
      ) : (
        <div className="modal-header">
          <h2>{isCreate ? ' Add Supplier Account' : ' Edit Company Profile'}</h2>
          <button className="modal-close" onClick={onClose}>[X]</button>
        </div>
      )}

      {isCreate && (
        <p className="form-hint" style={{ margin: '0 0 12px' }}>
          Create the supplier&apos;s login and company profile. They can list products after signing in.
        </p>
      )}

      {alert && (
        <div className={`alert alert-${alert.type}`}>
          {alert.message}
        </div>
      )}

      <form onSubmit={handleSubmit} className="edit-company-form">
        <div className="form-section">
          <h3> Company Information</h3>
          <div className="form-group">
            <label> Company Logo <small className="form-hint">(square image, shown on your storefront)</small></label>
            <div className="image-uploader">
              <label className="image-upload-btn">
                 {logo ? 'Change logo' : 'Upload logo'}
                <input type="file" accept="image/*" onChange={handleLogoChange} />
              </label>
              {logo && (
                <div className="image-preview-list">
                  <div className="image-preview-item">
                    <img src={logo} alt="Company logo preview" />
                    <button type="button" className="image-preview-remove" onClick={() => setLogo('')} title="Remove logo">[X]</button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="form-group">
            <label>Company Name *</label>
            <input type="text" name="name" value={formData.name} onChange={handleChange} required />
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea name="description" value={formData.description} onChange={handleChange} rows={3} />
          </div>
        </div>

        <div className="form-section">
          <h3> Location</h3>
          <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 14, background: 'var(--bg)', marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <strong>{locationPinned ? 'Map pin set' : 'Pin the warehouse on the map'}</strong>
                <div className="form-hint" style={{ marginTop: 4 }}>
                  One tap opens the map. Click a point or use your current location; the address and city fill in automatically.
                </div>
              </div>
              <span className="escon-badge">{locationPinned ? 'Ready' : 'Required'}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <button type="button" className="btn btn-primary" onClick={() => { setMapAutoLocate(false); setShowMapPicker(true); }}>
                Pick on map
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => { setMapAutoLocate(true); setShowMapPicker(true); }}>
                Use my current location
              </button>
            </div>
          </div>
          <div className="form-group">
            <label>City *</label>
            <select name="city" value={formData.city} onChange={handleChange} required>
              {ETHIOPIAN_CITIES.map(city => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Address / Location <small className="form-hint">(filled from the map)</small></label>
            <input type="text" name="location" value={formData.location} onChange={handleChange} />
          </div>
          <div className="location-preview">
            <small>
              Coordinates (WGS84): Lat {Math.abs(formData.lat).toFixed(6)}° {formData.lat >= 0 ? 'N' : 'S'}, Lng {Math.abs(formData.lng).toFixed(6)}° {formData.lng >= 0 ? 'E' : 'W'}
            </small>
          </div>
        </div>

        <div className="form-section">
          <h3> Contact Information</h3>
          <div className="form-row">
            <div className="form-group">
              <label>Phone</label>
              <input type="tel" name="phone" value={formData.phone} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>Email{isCreate ? ' *' : ''}</label>
              <input type="email" name="email" value={formData.email} onChange={handleChange} required={isCreate} autoComplete="email" />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Website</label>
              <input type="url" name="website" value={formData.website} onChange={handleChange} placeholder="https://..." />
            </div>
            <div className="form-group">
              <label>Working Hours</label>
              <input type="text" name="workingHours" value={formData.workingHours} onChange={handleChange} placeholder="Mon-Fri 8:00 AM - 5:00 PM" />
            </div>
          </div>
        </div>

        <div className="form-section">
          <h3> Legal & Compliance</h3>
          <div className="form-row">
            <div className="form-group">
              <label>TIN Number</label>
              <input type="text" name="tinNumber" value={formData.tinNumber} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>Business License</label>
              <input type="text" name="businessLicense" value={formData.businessLicense} onChange={handleChange} />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>VAT Number</label>
              <input type="text" name="vatNumber" value={formData.vatNumber} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label>Trade License Expiry</label>
              <input type="date" name="tradeLicenseExpiry" value={formData.tradeLicenseExpiry} onChange={handleChange} />
            </div>
          </div>
        </div>

        <div className="form-section">
          <h3> Account</h3>
          <div className="form-row">
            <div className="form-group">
              <label>{isCreate ? 'Contact Person *' : 'Full Name'}</label>
              <input type="text" name="fullName" value={formData.fullName} onChange={handleChange} required={isCreate} autoComplete="name" />
            </div>
            <div className="form-group">
              <label>{isCreate ? 'Password *' : 'New Password'} <small className="form-hint">{isCreate ? '(first sign-in password)' : '(leave blank to keep current)'}</small></label>
              <input type="password" name="newPassword" value={formData.newPassword} onChange={handleChange} placeholder="--------" autoComplete="new-password" required={isCreate} minLength={isCreate ? 4 : undefined} />
            </div>
          </div>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn-submit">{isCreate ? '[OK] Create supplier' : ' Save changes'}</button>
          {!embedded && <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>}
        </div>
      </form>

      {showMapPicker && (
        <MapPicker
          key={mapAutoLocate ? 'auto' : 'manual'}
          onLocationSelect={handleLocationSelect}
          onClose={() => setShowMapPicker(false)}
          initialLat={formData.lat}
          initialLng={formData.lng}
          initialAddress={formData.location}
          autoLocate={mapAutoLocate}
        />
      )}
    </>
  );

  if (embedded) {
    return <div className="form-container glass my-business-form">{body}</div>;
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content edit-company-modal" onClick={e => e.stopPropagation()}>
        {body}
      </div>
    </div>
  );
};

export default EditCompany;
