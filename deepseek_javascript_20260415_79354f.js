(function() {
    class RecommendationWidget {
        constructor(config) {
            this.config = {
                apiUrl: 'https://your-api.com',
                siteDomain: window.location.hostname,
                apiKey: config.apiKey || null,
                ...config
            };
            this.clientId = null;
            this.sessionId = null;
            this.widgetElement = null;
            this.isLoaded = false;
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
                const response = await fetch(`${this.config.apiUrl}/api/identify?site_domain=${this.config.siteDomain}`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(this.config.apiKey && { 'X-API-Key': this.config.apiKey })
                    },
                    credentials: 'include'
                });
                
                const data = await response.json();
                this.clientId = data.clientId;
                this.sessionId = data.sessionId;
                this.widgetConfig = data.widgetConfig;
                
                // Сохраняем конфигурацию для кастомизации
                if (this.widgetConfig) {
                    this.config = { ...this.config, ...this.widgetConfig };
                }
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
                        ...(this.config.apiKey && { 'X-API-Key': this.config.apiKey })
                    },
                    credentials: 'include',
                    body: JSON.stringify({
                        clientId: this.clientId,
                        sessionId: this.sessionId,
                        eventType,
                        productId,
                        metadata: {
                            ...metadata,
                            url: window.location.href,
                            referrer: document.referrer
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
            // Отслеживаем клики по товарам
            document.addEventListener('click', (e) => {
                const productElement = e.target.closest('[data-widget-product]');
                if (productElement) {
                    const productId = productElement.dataset.widgetProduct;
                    this.trackEvent('click', productId);
                }
                
                // Отслеживаем просмотры категорий
                const categoryElement = e.target.closest('[data-widget-category]');
                if (categoryElement) {
                    const category = categoryElement.dataset.widgetCategory;
                    this.trackEvent('view_category', null, { category });
                }
            });
            
            // Отслеживаем видимость товаров (Intersection Observer)
            const observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const productElement = entry.target;
                        const productId = productElement.dataset.widgetProduct;
                        if (productId && !productElement.dataset.widgetTracked) {
                            productElement.dataset.widgetTracked = 'true';
                            this.trackEvent('view_product', productId);
                        }
                    }
                });
            });
            
            document.querySelectorAll('[data-widget-product]').forEach(el => observer.observe(el));
        }
        
        async loadRecommendations() {
            if (!this.clientId) return;
            
            try {
                const response = await fetch(`${this.config.apiUrl}/api/recommendations/${this.clientId}?site_domain=${this.config.siteDomain}`, {
                    headers: {
                        ...(this.config.apiKey && { 'X-API-Key': this.config.apiKey })
                    },
                    credentials: 'include'
                });
                
                const data = await response.json();
                this.render(data.products, data.config);
            } catch (error) {
                console.error('Failed to load recommendations:', error);
            }
        }
        
        render(products, config) {
            if (!products || products.length === 0) return;
            
            // Создаем виджет
            this.widgetElement = document.createElement('div');
            this.widgetElement.id = 'widget-recommendations';
            this.widgetElement.className = 'widget-container';
            
            const theme = config?.theme || this.config.theme || {};
            const display = config?.display || this.config.display || {};
            
            const maxProducts = display.maxProducts || 5;
            const productsToShow = products.slice(0, maxProducts);
            
            const productsHtml = productsToShow.map(product => `
                <div class="widget-product" data-widget-product="${product.id}">
                    ${display.showImages !== false && product.image_url ? 
                        `<img src="${product.image_url}" alt="${product.name}" class="widget-product-image">` : ''}
                    <div class="widget-product-info">
                        <div class="widget-product-name">${product.name}</div>
                        ${display.showPrices !== false && product.price ? 
                            `<div class="widget-product-price">${product.price} ₽</div>` : ''}
                        ${product.product_url ? 
                            `<a href="${product.product_url}" target="_blank" class="widget-product-link">Подробнее</a>` : ''}
                    </div>
                </div>
            `).join('');
            
            this.widgetElement.innerHTML = `
                <div class="widget-header" style="background-color: ${theme.primaryColor || '#3B82F6'}">
                    <h3>${theme.title || 'Рекомендуем для вас'}</h3>
                    <button class="widget-close">×</button>
                </div>
                <div class="widget-content">
                    ${productsHtml}
                </div>
            `;
            
            // Добавляем стили позиционирования
            const position = theme.position || 'bottom-right';
            this.widgetElement.classList.add(`widget-${position}`);
            
            // Добавляем на страницу
            document.body.appendChild(this.widgetElement);
            
            // Обработчик закрытия
            const closeBtn = this.widgetElement.querySelector('.widget-close');
            if (closeBtn) {
                closeBtn.addEventListener('click', () => {
                    this.widgetElement.style.display = 'none';
                });
            }
            
            this.isLoaded = true;
        }
        
        injectStyles() {
            if (document.getElementById('widget-styles')) return;
            
            const styles = `
                .widget-container {
                    position: fixed;
                    z-index: 9999;
                    width: 320px;
                    background: white;
                    border-radius: 8px;
                    box-shadow: 0 4px 6px rgba(0,0,0,0.1);
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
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
                    padding: 12px 16px;
                    border-radius: 8px 8px 0 0;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    color: white;
                }
                
                .widget-header h3 {
                    margin: 0;
                    font-size: 16px;
                    font-weight: 500;
                }
                
                .widget-close {
                    background: none;
                    border: none;
                    color: white;
                    font-size: 20px;
                    cursor: pointer;
                    opacity: 0.8;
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
                    padding: 10px;
                    border-bottom: 1px solid #e5e7eb;
                    cursor: pointer;
                    transition: background-color 0.2s;
                }
                
                .widget-product:hover {
                    background-color: #f9fafb;
                }
                
                .widget-product-image {
                    width: 60px;
                    height: 60px;
                    object-fit: cover;
                    border-radius: 4px;
                }
                
                .widget-product-info {
                    flex: 1;
                }
                
                .widget-product-name {
                    font-size: 14px;
                    font-weight: 500;
                    margin-bottom: 4px;
                }
                
                .widget-product-price {
                    font-size: 12px;
                    color: #3B82F6;
                    font-weight: 600;
                }
                
                .widget-product-link {
                    font-size: 12px;
                    color: #6b7280;
                    text-decoration: none;
                }
                
                .widget-product-link:hover {
                    text-decoration: underline;
                }
            `;
            
            const styleSheet = document.createElement('style');
            styleSheet.id = 'widget-styles';
            styleSheet.textContent = styles;
            document.head.appendChild(styleSheet);
        }
    }
    
    // Инициализация виджета
    window.RecommendationWidget = RecommendationWidget;
    
    // Автоматическая инициализация при наличии конфига
    if (window.widgetConfig) {
        const widget = new RecommendationWidget(window.widgetConfig);
        widget.init();
    }
})();