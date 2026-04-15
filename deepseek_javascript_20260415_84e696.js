(function() {
    class RecommendationWidget {
        constructor(config) {
            this.config = {
                apiUrl: config.apiUrl || 'https://your-vercel-app.vercel.app',
                siteDomain: config.siteDomain || window.location.hostname,
                apiKey: config.apiKey || null,
                ...config
            };
            this.clientId = null;
            this.sessionId = null;
        }
        
        async init() {
            await this.identify();
            this.trackPageView();
            this.attachEventListeners();
            await this.loadRecommendations();
            this.injectStyles();
        }
        
        async identify() {
            try {
                const response = await fetch(`${this.config.apiUrl}/api/identify`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Site-Domain': this.config.siteDomain,
                        ...(this.config.apiKey && { 'X-API-Key': this.config.apiKey })
                    },
                    credentials: 'include'
                });
                
                if (!response.ok) throw new Error('Identification failed');
                
                const data = await response.json();
                this.clientId = data.clientId;
                this.sessionId = data.sessionId;
                this.widgetConfig = data.widgetConfig;
            } catch (error) {
                console.error('Widget identification failed:', error);
            }
        }
        
        async trackEvent(eventType, productId = null, metadata = {}) {
            if (!this.clientId) return;
            
            try {
                await fetch(`${this.config.apiUrl}/api/track`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Site-Domain': this.config.siteDomain,
                        ...(this.config.apiKey && { 'X-API-Key': this.config.apiKey })
                    },
                    credentials: 'include',
                    body: JSON.stringify({
                        clientId: this.clientId,
                        sessionId: this.sessionId,
                        eventType,
                        productId,
                        siteDomain: this.config.siteDomain,
                        metadata: {
                            ...metadata,
                            url: window.location.href,
                            referrer: document.referrer,
                            userAgent: navigator.userAgent
                        }
                    })
                });
            } catch (error) {
                console.error('Tracking failed:', error);
            }
        }
        
        trackPageView() {
            this.trackEvent('page_view');
        }
        
        attachEventListeners() {
            // Auto-track products with data-widget-product attribute
            const observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const element = entry.target;
                        const productId = element.dataset.widgetProduct;
                        if (productId && !element.dataset.tracked) {
                            element.dataset.tracked = 'true';
                            this.trackEvent('view_product', parseInt(productId));
                        }
                    }
                });
            }, { threshold: 0.5 });
            
            document.querySelectorAll('[data-widget-product]').forEach(el => observer.observe(el));
            
            // Track category views
            document.querySelectorAll('[data-widget-category]').forEach(el => {
                if (!el.dataset.categoryTracked) {
                    el.dataset.categoryTracked = 'true';
                    const category = el.dataset.widgetCategory;
                    this.trackEvent('view_category', null, { category });
                }
            });
        }
        
        async loadRecommendations() {
            if (!this.clientId) return;
            
            try {
                const response = await fetch(
                    `${this.config.apiUrl}/api/recommendations/${this.clientId}?site_domain=${this.config.siteDomain}`,
                    {
                        headers: {
                            ...(this.config.apiKey && { 'X-API-Key': this.config.apiKey })
                        },
                        credentials: 'include'
                    }
                );
                
                if (!response.ok) throw new Error('Failed to load recommendations');
                
                const data = await response.json();
                this.render(data.products, data.config);
            } catch (error) {
                console.error('Failed to load recommendations:', error);
            }
        }
        
        render(products, config) {
            if (!products || products.length === 0) return;
            
            // Remove existing widget if any
            const existingWidget = document.getElementById('widget-recommendations');
            if (existingWidget) existingWidget.remove();
            
            const widget = document.createElement('div');
            widget.id = 'widget-recommendations';
            widget.className = 'widget-container';
            
            const theme = config?.theme || this.widgetConfig?.theme || {};
            const display = config?.display || this.widgetConfig?.display || {};
            const maxProducts = display.maxProducts || 5;
            const productsToShow = products.slice(0, maxProducts);
            
            const productsHtml = productsToShow.map(product => `
                <div class="widget-product" data-widget-product="${product.id}">
                    ${display.showImages !== false && product.image_url ? 
                        `<img src="${product.image_url}" alt="${product.name}" class="widget-product-image" loading="lazy">` : ''}
                    <div class="widget-product-info">
                        <div class="widget-product-name">${this.escapeHtml(product.name)}</div>
                        ${display.showPrices !== false && product.price ? 
                            `<div class="widget-product-price">${product.price} ₽</div>` : ''}
                        ${product.product_url ? 
                            `<a href="${product.product_url}" target="_blank" rel="noopener noreferrer" class="widget-product-link">Подробнее →</a>` : ''}
                    </div>
                </div>
            `).join('');
            
            widget.innerHTML = `
                <div class="widget-header" style="background-color: ${theme.primaryColor || '#3B82F6'}">
                    <h3>${this.escapeHtml(theme.title || 'Рекомендуем для вас')}</h3>
                    <button class="widget-close" aria-label="Close">×</button>
                </div>
                <div class="widget-content">
                    ${productsHtml}
                </div>
            `;
            
            const position = theme.position || 'bottom-right';
            widget.classList.add(`widget-${position}`);
            
            document.body.appendChild(widget);
            
            // Close button handler
            const closeBtn = widget.querySelector('.widget-close');
            if (closeBtn) {
                closeBtn.addEventListener('click', () => {
                    widget.style.display = 'none';
                });
            }
            
            // Track clicks on products
            widget.querySelectorAll('.widget-product').forEach(productEl => {
                productEl.addEventListener('click', (e) => {
                    if (e.target.closest('.widget-product-link')) return;
                    const productId = productEl.dataset.widgetProduct;
                    this.trackEvent('click', parseInt(productId));
                });
            });
        }
        
        escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }
        
        injectStyles() {
            if (document.getElementById('widget-styles')) return;
            
            const styles = `
                .widget-container {
                    position: fixed;
                    z-index: 10000;
                    width: 360px;
                    max-width: calc(100vw - 40px);
                    background: white;
                    border-radius: 12px;
                    box-shadow: 0 10px 40px rgba(0,0,0,0.15);
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    animation: widgetSlideIn 0.3s ease-out;
                }
                
                @keyframes widgetSlideIn {
                    from {
                        opacity: 0;
                        transform: translateY(20px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }
                
                .widget-bottom-right {
                    bottom: 20px;
                    right: 20px;
                }
                
                .widget-bottom-left {
                    bottom: 20px;
                    left: 20px;
                }
                
                .widget-top-right {
                    top: 20px;
                    right: 20px;
                }
                
                .widget-top-left {
                    top: 20px;
                    left: 20px;
                }
                
                .widget-header {
                    padding: 14px 18px;
                    border-radius: 12px 12px 0 0;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    color: white;
                    cursor: move;
                }
                
                .widget-header h3 {
                    margin: 0;
                    font-size: 16px;
                    font-weight: 600;
                }
                
                .widget-close {
                    background: none;
                    border: none;
                    color: white;
                    font-size: 24px;
                    cursor: pointer;
                    opacity: 0.8;
                    transition: opacity 0.2s;
                    line-height: 1;
                    padding: 0;
                    width: 24px;
                    height: 24px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                
                .widget-close:hover {
                    opacity: 1;
                }
                
                .widget-content {
                    padding: 12px;
                    max-height: 400px;
                    overflow-y: auto;
                }
                
                .widget-product {
                    display: flex;
                    gap: 12px;
                    padding: 12px;
                    border-bottom: 1px solid #e5e7eb;
                    cursor: pointer;
                    transition: background-color 0.2s;
                    text-decoration: none;
                    color: inherit;
                }
                
                .widget-product:hover {
                    background-color: #f9fafb;
                }
                
                .widget-product:last-child {
                    border-bottom: none;
                }
                
                .widget-product-image {
                    width: 60px;
                    height: 60px;
                    object-fit: cover;
                    border-radius: 8px;
                    flex-shrink: 0;
                }
                
                .widget-product-info {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }
                
                .widget-product-name {
                    font-size: 14px;
                    font-weight: 500;
                    color: #1f2937;
                    line-height: 1.4;
                }
                
                .widget-product-price {
                    font-size: 13px;
                    color: #3B82F6;
                    font-weight: 600;
                }
                
                .widget-product-link {
                    font-size: 12px;
                    color: #6b7280;
                    text-decoration: none;
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                }
                
                .widget-product-link:hover {
                    color: #3B82F6;
                    text-decoration: underline;
                }
                
                @media (max-width: 640px) {
                    .widget-container {
                        width: calc(100vw - 40px);
                        bottom: 10px;
                        right: 10px;
                        left: 10px;
                        margin: 0 auto;
                    }
                }
            `;
            
            const styleSheet = document.createElement('style');
            styleSheet.id = 'widget-styles';
            styleSheet.textContent = styles;
            document.head.appendChild(styleSheet);
        }
    }
    
    window.RecommendationWidget = RecommendationWidget;
    
    // Auto-initialize if config exists
    if (window.widgetConfig) {
        const widget = new RecommendationWidget(window.widgetConfig);
        widget.init();
    }
})();