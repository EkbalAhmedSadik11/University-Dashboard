// ==========================================
// CONFIGURATION & SETUP
// ==========================================

// REPLACE WITH YOUR SUPABASE PROJECT CREDENTIALS
const SUPABASE_URL = 'https://errhfqpieusjyhcqmkvf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVycmhmcXBpZXVzanloY3Fta3ZmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjMyMjI5NDYsImV4cCI6MjA3ODc5ODk0Nn0.itCPW4NSpDHFA4M3luacuPI8WC6RcR3i1_sXFPL47Eg';
const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ADMIN CONFIGURATION
// These emails will have their usernames highlighted in red
const ADMIN_EMAILS = [
    'reganddev@gmail.com',
    'admin@university.edu',
    'admin@college.edu'
];

// State Variables
let currentUser = null;
let currentUserProfile = null;
let isAdmin = false;
let currentCommentsEntity = null; // { id: uuid, type: 'post'|'notice'|'news' }
let isInitializing = true; 
let isLoggingOut = false; 

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
    if (sessionStorage.getItem('isLoggingOut') === 'true') {
        sessionStorage.removeItem('isLoggingOut');
    }
    
    setupAuthListener(); 
    await checkAuth(); 
    initializeEventListeners();
    initializeTheme();
    
    setTimeout(() => {
        isInitializing = false;
        isLoggingOut = false; 
    }, 1000);
});

function initializeEventListeners() {
    // Auth Forms
    document.getElementById('signinForm')?.addEventListener('submit', handleSignin);
    document.getElementById('signupForm')?.addEventListener('submit', handleSignup);
    document.getElementById('showSignup')?.addEventListener('click', (e) => {
        e.preventDefault();
        toggleAuthMode('signup');
    });
    document.getElementById('showSignin')?.addEventListener('click', (e) => {
        e.preventDefault();
        toggleAuthMode('signin');
    });

    // Navigation
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => switchPage(btn.dataset.page));
    });
    document.getElementById('sidebarProfileBtn')?.addEventListener('click', () => switchPage('profile'));
    document.getElementById('sidebarLogoutBtn')?.addEventListener('click', handleLogout);
    document.getElementById('sidebarComplainBtn')?.addEventListener('click', () => {
        alert('Complaints feature coming soon!');
    });

    // Sidebar Mobile
    document.getElementById('sidebarToggle')?.addEventListener('click', toggleSidebar);
    document.getElementById('closeSidebar')?.addEventListener('click', toggleSidebar);
    document.getElementById('sidebarOverlay')?.addEventListener('click', toggleSidebar);

    // Content Creation
    document.getElementById('createPostForm')?.addEventListener('submit', (e) => handleCreateContent(e, 'posts'));
    document.getElementById('createNoticeForm')?.addEventListener('submit', (e) => handleCreateContent(e, 'notices'));
    document.getElementById('createNewsForm')?.addEventListener('submit', (e) => handleCreateContent(e, 'news'));

    // File Input Previews
    setupFilePreview('imageUpload', 'uploadPreview', 'image');
    setupFilePreview('videoUpload', 'uploadPreview', 'video');
    setupFilePreview('noticeImageUpload', 'noticeUploadPreview', 'image');
    setupFilePreview('newsImageUpload', 'newsUploadPreview', 'image');

    // News Filters
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            loadNews(e.target.dataset.category);
        });
    });

    // Profile Editing
    document.getElementById('editProfileBtn')?.addEventListener('click', () => toggleProfileEdit(true));
    document.getElementById('cancelEditBtn')?.addEventListener('click', () => toggleProfileEdit(false));
    document.getElementById('profileForm')?.addEventListener('submit', handleProfileUpdate);
    
    document.getElementById('changePicBtn')?.addEventListener('click', () => document.getElementById('profilePicUpload').click());
    document.getElementById('profilePicUpload')?.addEventListener('change', handleProfilePicPreview);
    document.getElementById('deletePicBtn')?.addEventListener('click', handleDeleteProfilePic);

    // Comments Modal
    document.getElementById('closeCommentsModal')?.addEventListener('click', closeCommentsModal);
    document.getElementById('commentForm')?.addEventListener('submit', handlePostComment);
    window.onclick = (event) => {
        if (event.target == document.getElementById('commentsModal')) {
            closeCommentsModal();
        }
    };
}

// ==========================================
// AUTHENTICATION
// ==========================================

async function checkAuth() {
    if (isLoggingOut) {
        showAuthPage();
        return;
    }
    
    const { data: { session }, error } = await supabase.auth.getSession();
    
    if (error) {
        console.error('Auth check error:', error);
        showAuthPage();
        return;
    }
    
    if (session && session.user && !isLoggingOut) {
        currentUser = session.user;
        await checkAdminStatus();
        await loadUserProfile();
        showMainApp(); // Automatically show main app if valid session exists
    } else {
        currentUser = null;
        currentUserProfile = null;
        isAdmin = false;
        showAuthPage();
    }
}

function setupAuthListener() {
    supabase.auth.onAuthStateChange((event, session) => {
        if (isInitializing) return;
        
        if (event === 'SIGNED_OUT' || (!session && event !== 'INITIAL_SESSION')) {
            currentUser = null;
            currentUserProfile = null;
            isAdmin = false;
            showAuthPage();
        } else if (event === 'SIGNED_IN' && session && session.user) {
            currentUser = session.user;
            checkAdminStatus();
            loadUserProfile();
            showMainApp();
        } else if (event === 'TOKEN_REFRESHED' && session && session.user && currentUser) {
            currentUser = session.user;
        }
    });
}

async function checkAdminStatus() {
    try {
        const { data, error } = await supabase.rpc('is_admin', { user_id: currentUser.id });
        isAdmin = !!data;
        
        if (isAdmin) {
            document.getElementById('adminBadge').style.display = 'flex';
            document.getElementById('createNoticeSection').style.display = 'block';
            document.getElementById('createNewsSection').style.display = 'block';
        }
    } catch (err) {
        console.warn('Error checking admin status:', err);
        isAdmin = false;
    }
}

async function handleSignin(e) {
    e.preventDefault();
    const email = document.getElementById('signinEmail').value;
    const password = document.getElementById('signinPassword').value;
    const errorDiv = document.getElementById('signinError');
    const btn = document.getElementById('signinBtn');

    setLoading(btn, true);
    errorDiv.style.display = 'none';

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
        errorDiv.textContent = error.message;
        errorDiv.style.display = 'block';
        setLoading(btn, false);
    } else {
        await checkAuth();
        showMainApp(); 
    }
}

async function handleSignup(e) {
    e.preventDefault();
    const email = document.getElementById('signupEmail').value;
    const password = document.getElementById('signupPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const fullName = document.getElementById('fullName').value;
    const errorDiv = document.getElementById('signupError');
    const successDiv = document.getElementById('signupSuccess');
    const btn = document.getElementById('signupBtn');

    if (password !== confirmPassword) {
        errorDiv.textContent = "Passwords do not match";
        errorDiv.style.display = 'block';
        return;
    }

    setLoading(btn, true);
    errorDiv.style.display = 'none';
    successDiv.style.display = 'none';

    const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: { full_name: fullName }
        }
    });

    if (error) {
        errorDiv.textContent = error.message;
        errorDiv.style.display = 'block';
    } else {
        successDiv.textContent = "Account created! Please check your email to verify.";
        successDiv.style.display = 'block';
        document.getElementById('signupForm').reset();
    }
    setLoading(btn, false);
}

async function handleLogout() {
    isLoggingOut = true;
    currentUser = null;
    currentUserProfile = null;
    isAdmin = false;
    
    // Clear saved page state on logout
    localStorage.removeItem('lastPage');
    
    showAuthPage();
    
    try {
        const { error } = await supabase.auth.signOut();
        if (error) console.error('Logout error:', error);
    } catch (err) {
        console.error('Logout Exception:', err);
    }
    
    setTimeout(() => {
        isLoggingOut = false;
    }, 500);
}

// ==========================================
// PROFILE MANAGEMENT
// ==========================================

async function loadUserProfile() {
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', currentUser.id)
            .single();

        if (data) {
            currentUserProfile = data;
            updateProfileDisplay();
            fillProfileForm();
        }
    } catch (err) {
        console.error('Error loading profile:', err);
    }
}

function updateProfileDisplay() {
    if (!currentUserProfile) return;

    // Check if current user is admin for local display
    const isUserAdmin = ADMIN_EMAILS.includes(currentUserProfile.email);
    const nameColor = isUserAdmin ? '#f59e0b' : 'inherit'; // Golden yellow for admin
    const adminIcon = isUserAdmin ? '<i class="fas fa-shield-alt" style="margin-left: 0.5rem; color: #f59e0b;"></i>' : '';

    const displayNameEl = document.getElementById('displayName');
    displayNameEl.innerHTML = (currentUserProfile.full_name || 'Student') + adminIcon;
    displayNameEl.style.color = nameColor;
    if(isUserAdmin) displayNameEl.style.fontWeight = 'bold';

    document.getElementById('displayEmail').textContent = currentUserProfile.email;
    document.getElementById('navInitials').textContent = getInitials(currentUserProfile.full_name);
    document.getElementById('avatarInitials').textContent = getInitials(currentUserProfile.full_name);

    const avatarUrl = currentUserProfile.avatar_url;
    const avatarImg = document.getElementById('avatarImage');
    const avatarPlaceholder = document.getElementById('avatarInitials');
    const navAvatar = document.getElementById('navAvatar');
    const editPreview = document.getElementById('editProfilePreview');

    if (avatarUrl) {
        avatarImg.src = avatarUrl;
        avatarImg.style.display = 'block';
        avatarPlaceholder.style.display = 'none';
        navAvatar.innerHTML = `<img src="${avatarUrl}" alt="Avatar">`;
        editPreview.src = avatarUrl;
    } else {
        avatarImg.style.display = 'none';
        avatarPlaceholder.style.display = 'block';
        navAvatar.innerHTML = `<span id="navInitials">${getInitials(currentUserProfile.full_name)}</span>`;
        editPreview.src = 'assets/default-avatar.png';
    }

    const fields = ['Department', 'Class', 'Section', 'Nickname', 'Gender', 'Age', 'Hobby', 'Bio'];
    fields.forEach(field => {
        const key = field.toLowerCase();
        const el = document.getElementById(`display${field}`);
        if (el) el.textContent = currentUserProfile[key] || '-';
    });
}

function handleProfilePicPreview(e) {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            document.getElementById('editProfilePreview').src = e.target.result;
        }
        reader.readAsDataURL(file);
    }
}

async function handleDeleteProfilePic() {
    if (!confirm('Are you sure you want to delete your profile picture?')) return;
    
    document.getElementById('editProfilePreview').src = 'assets/default-avatar.png';
    document.getElementById('profilePicUpload').value = '';

    try {
        const { error } = await supabase
            .from('profiles')
            .update({ avatar_url: null })
            .eq('id', currentUser.id);

        if (error) throw error;
        
        currentUserProfile.avatar_url = null;
        updateProfileDisplay();
        alert('Profile picture removed.');
    } catch (err) {
        alert('Error removing picture: ' + err.message);
    }
}

async function handleProfileUpdate(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    setLoading(btn, true);

    const formData = {
        nickname: document.getElementById('nickname').value,
        age: document.getElementById('age').value || null,
        gender: document.getElementById('gender').value,
        department: document.getElementById('department').value,
        class: document.getElementById('class').value,
        section: document.getElementById('section').value,
        hobby: document.getElementById('hobby').value,
        bio: document.getElementById('bio').value
    };

    const fileInput = document.getElementById('profilePicUpload');
    if (fileInput.files.length > 0) {
        const file = fileInput.files[0];
        const fileExt = file.name.split('.').pop();
        const fileName = `${currentUser.id}/avatar_${Date.now()}.${fileExt}`;
        
        const { error: uploadError } = await supabase.storage
            .from('media')
            .upload(fileName, file, { upsert: true });

        if (!uploadError) {
            const { data: { publicUrl } } = supabase.storage
                .from('media')
                .getPublicUrl(fileName);
            formData.avatar_url = publicUrl;
        }
    }

    const { error } = await supabase
        .from('profiles')
        .update(formData)
        .eq('id', currentUser.id);

    if (error) {
        document.getElementById('profileError').textContent = error.message;
        document.getElementById('profileError').style.display = 'block';
    } else {
        document.getElementById('profileSuccess').textContent = 'Profile updated successfully!';
        document.getElementById('profileSuccess').style.display = 'block';
        await loadUserProfile();
        setTimeout(() => {
            toggleProfileEdit(false);
            document.getElementById('profileSuccess').style.display = 'none';
        }, 1500);
    }
    setLoading(btn, false);
}

// ==========================================
// FEED / NEWS / NOTICES
// ==========================================

async function loadFeed() {
    const container = document.getElementById('postsContainer');
    container.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin"></i> Loading...</div>';

    // Added 'email' to profiles selection
    const { data, error } = await supabase
        .from('posts')
        .select(`*, profiles(full_name, avatar_url, department, email)`)
        .order('created_at', { ascending: false });

    if (error) {
        container.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
        return;
    }

    renderContent(data, container, 'posts');
}

async function loadNotices() {
    const container = document.getElementById('noticesContainer');
    container.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin"></i> Loading...</div>';

    // Added 'email' to profiles selection
    const { data, error } = await supabase
        .from('notices')
        .select(`*, profiles(full_name, email)`)
        .order('created_at', { ascending: false });

    if (error) {
        container.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
        return;
    }

    renderContent(data, container, 'notices');
}

async function loadNews(category = 'all') {
    const container = document.getElementById('newsContainer');
    container.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin"></i> Loading...</div>';

    // Added 'email' to profiles selection
    let query = supabase
        .from('news')
        .select(`*, profiles(full_name, email)`)
        .order('created_at', { ascending: false });

    if (category !== 'all') {
        query = query.eq('category', category);
    }

    const { data, error } = await query;

    if (error) {
        container.innerHTML = `<div class="error-message">Error: ${error.message}</div>`;
        return;
    }

    renderContent(data, container, 'news');
}

async function handleCreateContent(e, table) {
    e.preventDefault();
    const form = e.target;
    const btn = form.querySelector('button[type="submit"]');
    setLoading(btn, true);

    const contentData = {
        user_id: currentUser.id
    };

    if (table === 'posts') {
        contentData.content = document.getElementById('postContent').value;
    } else if (table === 'notices') {
        contentData.title = document.getElementById('noticeTitle').value;
        contentData.content = document.getElementById('noticeContent').value;
    } else if (table === 'news') {
        contentData.title = document.getElementById('newsTitle').value;
        contentData.content = document.getElementById('newsContent').value;
        contentData.category = document.getElementById('newsCategory').value;
    }

    const mediaFiles = getMediaFilesFromForm(table); 
    const imageUrls = [];
    
    if (mediaFiles.images) {
        for (let file of mediaFiles.images) {
            try {
                const url = await uploadFile(file, 'images');
                if (url) imageUrls.push(url);
            } catch (error) {
                console.error('Error uploading image:', error);
                alert(`Error uploading image: ${file.name}. Please try again.`);
            }
        }
    }
    if (imageUrls.length > 0) contentData.image_urls = imageUrls;

    if (mediaFiles.video) {
        try {
            contentData.video_url = await uploadFile(mediaFiles.video, 'videos');
        } catch (error) {
            console.error('Error uploading video:', error);
            alert(`Error uploading video: ${mediaFiles.video.name}. Please try again.`);
        }
    }

    if (mediaFiles.doc) {
        try {
            contentData.file_url = await uploadFile(mediaFiles.doc, 'docs');
            contentData.file_name = mediaFiles.doc.name;
        } catch (error) {
            console.error('Error uploading document:', error);
            alert(`Error uploading document: ${mediaFiles.doc.name}. Please try again.`);
        }
    }

    const { error } = await supabase.from(table).insert(contentData);

    if (error) {
        alert('Error creating post: ' + error.message);
    } else {
        form.reset();
        clearPreviews(table);
        if(table === 'posts') loadFeed();
        if(table === 'notices') loadNotices();
        if(table === 'news') loadNews('all');
    }
    setLoading(btn, false);
}

// ==========================================
// CONTENT RENDERING
// ==========================================

function renderContent(items, container, type) {
    container.innerHTML = '';
    
    if (!items || items.length === 0) {
        container.innerHTML = '<div class="no-content">No content to display.</div>';
        return;
    }

    items.forEach(item => {
        const card = document.createElement('div');
        card.className = 'post-card';
        
        const profile = item.profiles || {};
        const authorName = profile.full_name || 'Unknown User';
        const dateStr = new Date(item.created_at).toLocaleDateString() + ' ' + new Date(item.created_at).toLocaleTimeString();
        
        // CHECK ADMIN STATUS
        const isAuthorAdmin = ADMIN_EMAILS.includes(profile.email);
        // Apply Golden Yellow Color and Icon if Admin
        const adminIconHtml = isAuthorAdmin ? ' <i class="fas fa-shield-alt" style="color: #f59e0b; font-size: 0.9em;"></i>' : '';
        const nameStyle = isAuthorAdmin ? 'style="color: #f59e0b; font-weight: bold;"' : '';

        let avatarHtml = `<div class="post-avatar"><span>${getInitials(authorName)}</span></div>`;
        if (profile.avatar_url) {
            avatarHtml = `<div class="post-avatar"><img src="${profile.avatar_url}" alt="User"></div>`;
        }

        let deleteBtn = '';
        if (currentUser && (currentUser.id === item.user_id || isAdmin)) {
            deleteBtn = `<button class="post-delete-btn" onclick="deleteItem('${type}', '${item.id}')"><i class="fas fa-trash"></i></button>`;
        }

        let titleHtml = '';
        if (item.title) titleHtml = `<h4 class="post-title">${item.title}</h4>`;
        if (item.category) titleHtml += `<span class="badge" style="margin-bottom:0.5rem;display:inline-block">${item.category}</span>`;

        let mediaHtml = '';
        if (item.image_urls && item.image_urls.length > 0) {
            mediaHtml += `<div class="post-media">`;
            item.image_urls.forEach(url => {
                mediaHtml += `<img src="${url}" loading="lazy" alt="Post Image">`;
            });
            mediaHtml += `</div>`;
        }
        if (item.video_url) {
            mediaHtml += `<div class="post-media"><video src="${item.video_url}" controls></video></div>`;
        }
        if (item.file_url) {
            mediaHtml += `<div class="post-file">
                <i class="fas fa-file-alt"></i>
                <a href="${item.file_url}" target="_blank">${item.file_name || 'Download Attachment'}</a>
            </div>`;
        }

        // Updated Name Rendering: Removed admin badge, applied nameStyle
        card.innerHTML = `
            <div class="post-header">
                <div class="post-user-info">
                    ${avatarHtml}
                    <div class="post-info">
                        <h4 ${nameStyle}>${authorName}${adminIconHtml}</h4>
                        <p>${dateStr}</p>
                    </div>
                </div>
                ${deleteBtn}
            </div>
            ${titleHtml}
            <div class="post-content">${linkify(item.content)}</div>
            ${mediaHtml}
            
            <div class="post-actions">
                <div class="action-buttons">
                    <button class="action-btn" id="like-btn-${item.id}" onclick="toggleLike('${type}', '${item.id}')">
                        <i class="far fa-heart"></i> <span id="like-count-${item.id}">Like</span>
                    </button>
                    <button class="action-btn" onclick="openCommentsModal('${type}', '${item.id}')">
                        <i class="far fa-comment"></i> Comment
                    </button>
                </div>
            </div>
        `;
        
        container.appendChild(card);
        updateLikeButtonState(type, item.id);
    });
}

// ==========================================
// INTERACTIVITY (LIKES & COMMENTS)
// ==========================================

async function updateLikeButtonState(type, id) {
    const btn = document.getElementById(`like-btn-${id}`);
    const countSpan = document.getElementById(`like-count-${id}`);
    if (!btn || !countSpan) return;
    
    if (!currentUser) {
        countSpan.textContent = 'Like';
        return;
    }
    
    const { count, error } = await supabase
        .from('likes')
        .select('*', { count: 'exact', head: true })
        .eq('record_id', id)
        .eq('record_type', type);

    if (!error && countSpan) {
        countSpan.textContent = count > 0 ? count : 'Like';
    }

    const { data } = await supabase
        .from('likes')
        .select('id')
        .eq('record_id', id)
        .eq('record_type', type)
        .eq('user_id', currentUser.id);

    if (data && data.length > 0 && btn) {
        btn.classList.add('liked');
        const icon = btn.querySelector('i');
        if (icon) {
            icon.classList.remove('far');
            icon.classList.add('fas');
        }
    }
}

async function toggleLike(type, id) {
    if (!currentUser) {
        alert('Please log in to like posts.');
        return;
    }
    
    const btn = document.getElementById(`like-btn-${id}`);
    if (!btn) return;
    
    const isLiked = btn.classList.contains('liked');
    
    if (isLiked) {
        const { error } = await supabase
            .from('likes')
            .delete()
            .eq('record_id', id)
            .eq('record_type', type)
            .eq('user_id', currentUser.id);
            
        if (!error) {
            btn.classList.remove('liked');
            const icon = btn.querySelector('i');
            if (icon) {
                icon.classList.remove('fas');
                icon.classList.add('far');
            }
            updateLikeButtonState(type, id);
        }
    } else {
        const { error } = await supabase
            .from('likes')
            .insert({
                user_id: currentUser.id,
                record_id: id,
                record_type: type
            });
            
        if (!error) {
            btn.classList.add('liked');
            const icon = btn.querySelector('i');
            if (icon) {
                icon.classList.remove('far');
                icon.classList.add('fas');
            }
            updateLikeButtonState(type, id); 
        } else {
            console.error("Like failed:", error.message);
        }
    }
}

async function openCommentsModal(type, id) {
    currentCommentsEntity = { type, id };
    const modal = document.getElementById('commentsModal');
    const list = document.getElementById('commentsList');
    
    modal.style.display = 'block';
    list.innerHTML = '<div class="loading-small"><i class="fas fa-spinner fa-spin"></i> Loading...</div>';
    
    // Added 'email' to profile select for admin check in comments
    const { data, error } = await supabase
        .from('comments')
        .select(`*, profiles(full_name, avatar_url, email)`)
        .eq('record_id', id)
        .eq('record_type', type)
        .order('created_at', { ascending: true });

    list.innerHTML = '';
    
    if (error) {
        list.innerHTML = '<div style="padding:1rem;text-align:center">Comments are currently unavailable.</div>';
        return;
    }

    if (data.length === 0) {
        list.innerHTML = '<div style="padding:1rem;text-align:center;color:#666">No comments yet. Be the first!</div>';
    } else {
        data.forEach(comment => {
            const div = document.createElement('div');
            div.className = 'comment-item';
            
            // Check Admin for Comments
            const isCommenterAdmin = ADMIN_EMAILS.includes(comment.profiles?.email);
            const adminIconHtml = isCommenterAdmin ? ' <i class="fas fa-shield-alt" style="color: #f59e0b; font-size: 0.85em;"></i>' : '';
            const nameStyle = isCommenterAdmin ? 'style="color: #f59e0b; font-weight: bold;"' : '';
            
            const avatar = comment.profiles?.avatar_url 
                ? `<img src="${comment.profiles.avatar_url}">` 
                : `<span>${getInitials(comment.profiles?.full_name)}</span>`;

            div.innerHTML = `
                <div class="comment-avatar">${avatar}</div>
                <div class="comment-content">
                    <div class="comment-author" ${nameStyle}>
                        ${comment.profiles?.full_name || 'User'}${adminIconHtml}
                        <span class="comment-date" style="color: var(--text-secondary); font-weight: normal; font-size: 0.8em;">${new Date(comment.created_at).toLocaleDateString()}</span>
                    </div>
                    <div class="comment-text">${linkify(comment.content)}</div>
                </div>
            `;
            list.appendChild(div);
        });
        list.scrollTop = list.scrollHeight;
    }
}

function closeCommentsModal() {
    document.getElementById('commentsModal').style.display = 'none';
    currentCommentsEntity = null;
}

async function handlePostComment(e) {
    e.preventDefault();
    if (!currentCommentsEntity) return;
    
    if (!currentUser) {
        alert('Please log in to post comments.');
        return;
    }

    const input = document.getElementById('commentInput');
    if (!input) return;
    
    const content = input.value.trim();
    if (!content) return;

    const { error } = await supabase
        .from('comments')
        .insert({
            user_id: currentUser.id,
            record_id: currentCommentsEntity.id,
            record_type: currentCommentsEntity.type,
            content: content
        });

    if (error) {
        alert('Failed to post comment.');
        console.error(error);
    } else {
        input.value = '';
        openCommentsModal(currentCommentsEntity.type, currentCommentsEntity.id); 
    }
}

async function deleteItem(table, id) {
    if (!confirm('Are you sure you want to delete this?')) return;
    
    const { error } = await supabase.from(table).delete().eq('id', id);
    
    if (error) alert('Error deleting: ' + error.message);
    else {
        if(table === 'posts') loadFeed();
        if(table === 'notices') loadNotices();
        if(table === 'news') loadNews();
    }
}

// ==========================================
// UTILITIES
// ==========================================

async function uploadFile(file, folder) {
    const ext = file.name.split('.').pop();
    const fileName = `${folder}/${Date.now()}_${Math.random().toString(36).substr(2, 9)}.${ext}`;
    
    const { error } = await supabase.storage.from('media').upload(fileName, file);
    if (error) throw error;
    
    const { data } = supabase.storage.from('media').getPublicUrl(fileName);
    return data.publicUrl;
}

function getMediaFilesFromForm(type) {
    const prefix = type === 'posts' ? '' : (type === 'notices' ? 'notice' : 'news');
    const imgId = prefix ? prefix + 'ImageUpload' : 'imageUpload';
    const vidId = prefix ? prefix + 'VideoUpload' : 'videoUpload';
    const fileId = prefix ? prefix + 'FileUpload' : 'fileUpload';

    return {
        images: document.getElementById(imgId)?.files,
        video: document.getElementById(vidId)?.files[0],
        doc: document.getElementById(fileId)?.files[0]
    };
}

function clearPreviews(type) {
    const prefix = type === 'posts' ? '' : (type === 'notices' ? 'notice' : 'news');
    const containerId = prefix ? prefix + 'UploadPreview' : 'uploadPreview';
    document.getElementById(containerId).innerHTML = '';
}

function setupFilePreview(inputId, previewId, type) {
    const input = document.getElementById(inputId);
    if(!input) return;
    
    input.addEventListener('change', function(e) {
        const container = document.getElementById(previewId);
        container.innerHTML = ''; 
        
        Array.from(this.files).forEach(file => {
            const div = document.createElement('div');
            div.className = 'preview-item';
            
            const removeBtn = document.createElement('button');
            removeBtn.className = 'preview-remove';
            removeBtn.innerHTML = '<i class="fas fa-times"></i>';
            removeBtn.onclick = () => { div.remove(); input.value = ''; };
            
            if (type === 'image') {
                const img = document.createElement('img');
                img.src = URL.createObjectURL(file);
                div.appendChild(img);
            } else if (type === 'video') {
                const vid = document.createElement('video');
                vid.src = URL.createObjectURL(file);
                div.appendChild(vid);
            }
            
            div.appendChild(removeBtn);
            container.appendChild(div);
        });
    });
}

function toggleAuthMode(mode) {
    if (mode === 'signup') {
        document.getElementById('signinSection').style.display = 'none';
        document.getElementById('signupSection').style.display = 'block';
    } else {
        document.getElementById('signinSection').style.display = 'block';
        document.getElementById('signupSection').style.display = 'none';
    }
}

function showAuthPage() {
    document.getElementById('authPage').style.display = 'flex';
    document.getElementById('mainApp').style.display = 'none';
}

function showMainApp() {
    document.getElementById('authPage').style.display = 'none';
    document.getElementById('mainApp').style.display = 'block';
    
    // Restore the last visited page, or default to feed
    const savedPage = localStorage.getItem('lastPage') || 'feed';
    switchPage(savedPage);
}

function switchPage(pageId) {
    document.querySelectorAll('main').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    
    document.getElementById(`${pageId}Page`).style.display = 'block';
    
    const navBtn = document.querySelector(`.nav-btn[data-page="${pageId}"]`);
    if(navBtn) navBtn.classList.add('active');

    document.getElementById('sidebar').classList.remove('active');
    document.getElementById('sidebarOverlay').classList.remove('active');

    // Save the current page to localStorage for persistence across refreshes
    localStorage.setItem('lastPage', pageId);

    if(pageId === 'feed') loadFeed();
    if(pageId === 'notices') loadNotices();
    if(pageId === 'news') loadNews();
    if(pageId === 'profile') loadUserProfile();
}

function toggleProfileEdit(show) {
    document.getElementById('profileView').style.display = show ? 'none' : 'block';
    document.getElementById('profileForm').style.display = show ? 'block' : 'none';
    if(show) fillProfileForm();
}

function fillProfileForm() {
    if(!currentUserProfile) return;
    document.getElementById('nickname').value = currentUserProfile.nickname || '';
    document.getElementById('age').value = currentUserProfile.age || '';
    document.getElementById('gender').value = currentUserProfile.gender || '';
    document.getElementById('department').value = currentUserProfile.department || '';
    document.getElementById('class').value = currentUserProfile.class || '';
    document.getElementById('section').value = currentUserProfile.section || '';
    document.getElementById('hobby').value = currentUserProfile.hobby || '';
    document.getElementById('bio').value = currentUserProfile.bio || '';
}

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('active');
    document.getElementById('sidebarOverlay').classList.toggle('active');
}

function initializeTheme() {
    const isDark = localStorage.getItem('theme') === 'dark';
    if(isDark) document.body.setAttribute('data-theme', 'dark');
    
    document.getElementById('themeToggle').addEventListener('click', () => {
        const current = document.body.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        document.body.setAttribute('data-theme', next);
        localStorage.setItem('theme', next);
    });
}

function getInitials(name) {
    return name ? name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) : 'U';
}

function setLoading(btn, isLoading) {
    if (isLoading) {
        btn.disabled = true;
        // Store original text in data attribute before changing
        if (!btn.dataset.originalText) {
            btn.dataset.originalText = btn.innerHTML;
        }
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
    } else {
        btn.disabled = false;
        // Restore original text from data attribute or use defaults
        if (btn.dataset.originalText) {
            btn.innerHTML = btn.dataset.originalText;
            delete btn.dataset.originalText;
        } else {
            // Fallback to ID-based or form-based text
            if(btn.id === 'signinBtn') btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Sign In';
            else if(btn.id === 'signupBtn') btn.innerHTML = '<i class="fas fa-user-plus"></i> Sign Up';
            else {
                // Check which form the button belongs to
                const form = btn.closest('form');
                if (form) {
                    if (form.id === 'createPostForm') btn.innerHTML = '<i class="fas fa-paper-plane"></i> Post';
                    else if (form.id === 'createNoticeForm') btn.innerHTML = '<i class="fas fa-bullhorn"></i> Publish Notice';
                    else if (form.id === 'createNewsForm') btn.innerHTML = '<i class="fas fa-newspaper"></i> Publish News';
                    else if (form.id === 'profileForm') btn.innerHTML = '<i class="fas fa-save"></i> Save Profile';
                }
            }
        }
    }
}

function linkify(text) {
    if (!text) return '';
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    return text.replace(urlRegex, (url) => {
        return `<a href="${url}" target="_blank" class="text-link">${url}</a>`;
    });
}