import React, { useState, useEffect } from 'react';
import axios from 'axios';

const API_URL = 'https://your-api.com';
const ADMIN_KEY = 'your-admin-key'; // В реальности из env

function App() {
    const [sites, setSites] = useState([]);
    const [selectedSite, setSelectedSite] = useState(null);
    const [products, setProducts] = useState([]);
    const [rules, setRules] = useState([]);
    const [newProduct, setNewProduct] = useState({});
    const [newRule, setNewRule] = useState({});
    const [widgetConfig, setWidgetConfig] = useState({});

    useEffect(() => {
        fetchSites();
    }, []);

    const fetchSites = async () => {
        const response = await axios.get(`${API_URL}/api/admin/sites`, {
            headers: { 'X-Admin-Key': ADMIN_KEY }
        });
        setSites(response.data);
    };

    const selectSite = async (site) => {
        setSelectedSite(site);
        setWidgetConfig(site.widget_config);
        
        const [productsRes, rulesRes] = await Promise.all([
            axios.get(`${API_URL}/api/admin/sites/${site.id}/products`, {
                headers: { 'X-Admin-Key': ADMIN_KEY }
            }),
            axios.get(`${API_URL}/api/admin/sites/${site.id}/rules`, {
                headers: { 'X-Admin-Key': ADMIN_KEY }
            })
        ]);
        
        setProducts(productsRes.data);
        setRules(rulesRes.data);
    };

    const addProduct = async () => {
        const response = await axios.post(
            `${API_URL}/api/admin/sites/${selectedSite.id}/products`,
            newProduct,
            { headers: { 'X-Admin-Key': ADMIN_KEY } }
        );
        setProducts([...products, response.data]);
        setNewProduct({});
    };

    const addRule = async () => {
        const response = await axios.post(
            `${API_URL}/api/admin/sites/${selectedSite.id}/rules`,
            newRule,
            { headers: { 'X-Admin-Key': ADMIN_KEY } }
        );
        setRules([...rules, response.data]);
        setNewRule({});
    };

    const updateWidgetConfig = async () => {
        await axios.put(
            `${API_URL}/api/admin/sites/${selectedSite.id}/config`,
            { widget_config: widgetConfig },
            { headers: { 'X-Admin-Key': ADMIN_KEY } }
        );
        alert('Конфигурация обновлена');
    };

    return (
        <div className="min-h-screen bg-gray-100">
            <div className="container mx-auto p-8">
                <h1 className="text-3xl font-bold mb-8">Админ-панель виджета рекомендаций</h1>
                
                {/* Список сайтов */}
                <div className="bg-white rounded-lg shadow p-6 mb-8">
                    <h2 className="text-xl font-semibold mb-4">Сайты</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {sites.map(site => (
                            <div 
                                key={site.id}
                                className={`border rounded-lg p-4 cursor-pointer transition ${selectedSite?.id === site.id ? 'border-blue-500 bg-blue-50' : 'hover:border-gray-400'}`}
                                onClick={() => selectSite(site)}
                            >
                                <h3 className="font-semibold">{site.site_name || site.site_domain}</h3>
                                <p className="text-sm text-gray-600">{site.site_domain}</p>
                                <p className="text-xs text-gray-500 mt-2">API Key: {site.api_key?.slice(0, 16)}...</p>
                            </div>
                        ))}
                    </div>
                </div>
                
                {selectedSite && (
                    <>
                        {/* Настройка внешнего вида */}
                        <div className="bg-white rounded-lg shadow p-6 mb-8">
                            <h2 className="text-xl font-semibold mb-4">Настройка виджета</h2>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium mb-2">Основной цвет</label>
                                    <input 
                                        type="color" 
                                        value={widgetConfig.theme?.primaryColor || '#3B82F6'}
                                        onChange={e => setWidgetConfig({
                                            ...widgetConfig,
                                            theme: { ...widgetConfig.theme, primaryColor: e.target.value }
                                        })}
                                        className="w-full p-2 border rounded"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-2">Заголовок</label>
                                    <input 
                                        type="text" 
                                        value={widgetConfig.theme?.title || 'Рекомендуем для вас'}
                                        onChange={e => setWidgetConfig({
                                            ...widgetConfig,
                                            theme: { ...widgetConfig.theme, title: e.target.value }
                                        })}
                                        className="w-full p-2 border rounded"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-2">Позиция</label>
                                    <select 
                                        value={widgetConfig.theme?.position || 'bottom-right'}
                                        onChange={e => setWidgetConfig({
                                            ...widgetConfig,
                                            theme: { ...widgetConfig.theme, position: e.target.value }
                                        })}
                                        className="w-full p-2 border rounded"
                                    >
                                        <option value="bottom-right">Снизу справа</option>
                                        <option value="bottom-left">Снизу слева</option>
                                        <option value="top-right">Сверху справа</option>
                                        <option value="top-left">Сверху слева</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-2">Макс. товаров</label>
                                    <input 
                                        type="number" 
                                        value={widgetConfig.display?.maxProducts || 5}
                                        onChange={e => setWidgetConfig({
                                            ...widgetConfig,
                                            display: { ...widgetConfig.display, maxProducts: parseInt(e.target.value) }
                                        })}
                                        className="w-full p-2 border rounded"
                                    />
                                </div>
                            </div>
                            <button 
                                onClick={updateWidgetConfig}
                                className="mt-4 bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
                            >
                                Сохранить настройки
                            </button>
                        </div>
                        
                        {/* Управление товарами */}
                        <div className="bg-white rounded-lg shadow p-6 mb-8">
                            <h2 className="text-xl font-semibold mb-4">Товары</h2>
                            <div className="grid grid-cols-3 gap-4 mb-4">
                                <input 
                                    placeholder="Внешний ID" 
                                    value={newProduct.external_id || ''}
                                    onChange={e => setNewProduct({...newProduct, external_id: e.target.value})}
                                    className="p-2 border rounded"
                                />
                                <input 
                                    placeholder="Название" 
                                    value={newProduct.name || ''}
                                    onChange={e => setNewProduct({...newProduct, name: e.target.value})}
                                    className="p-2 border rounded"
                                />
                                <input 
                                    placeholder="Категория" 
                                    value={newProduct.category || ''}
                                    onChange={e => setNewProduct({...newProduct, category: e.target.value})}
                                    className="p-2 border rounded"
                                />
                                <input 
                                    placeholder="Цена" 
                                    type="number"
                                    value={newProduct.price || ''}
                                    onChange={e => setNewProduct({...newProduct, price: e.target.value})}
                                    className="p-2 border rounded"
                                />
                                <input 
                                    placeholder="URL изображения" 
                                    value={newProduct.image_url || ''}
                                    onChange={e => setNewProduct({...newProduct, image_url: e.target.value})}
                                    className="p-2 border rounded"
                                />
                                <input 
                                    placeholder="URL товара" 
                                    value={newProduct.product_url || ''}
                                    onChange={e => setNewProduct({...newProduct, product_url: e.target.value})}
                                    className="p-2 border rounded"
                                />
                            </div>
                            <button 
                                onClick={addProduct}
                                className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600"
                            >
                                Добавить товар
                            </button>
                            
                            <div className="mt-4 space-y-2">
                                {products.map(product => (
                                    <div key={product.id} className="border p-3 rounded flex justify-between items-center">
                                        <div>
                                            <strong>{product.name}</strong> - {product.category} - {product.price} ₽
                                        </div>
                                        <div className="text-sm text-gray-500">ID: {product.external_id}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                        
                        {/* Правила рекомендаций */}
                        <div className="bg-white rounded-lg shadow p-6">
                            <h2 className="text-xl font-semibold mb-4">Правила рекомендаций</h2>
                            <div className="grid grid-cols-3 gap-4 mb-4">
                                <input 
                                    placeholder="Название правила" 
                                    value={newRule.rule_name || ''}
                                    onChange={e => setNewRule({...newRule, rule_name: e.target.value})}
                                    className="p-2 border rounded"
                                />
                                <select 
                                    value={newRule.condition_type || ''}
                                    onChange={e => setNewRule({...newRule, condition_type: e.target.value})}
                                    className="p-2 border rounded"
                                >
                                    <option value="">Тип условия</option>
                                    <option value="category_viewed">Просмотр категории</option>
                                    <option value="product_viewed">Просмотр товара</option>
                                    <option value="frequently_bought_together">Часто покупают вместе</option>
                                </select>
                                <input 
                                    placeholder="Параметры (JSON)" 
                                    value={JSON.stringify(newRule.condition_params || {})}
                                    onChange={e => {
                                        try {
                                            setNewRule({...newRule, condition_params: JSON.parse(e.target.value)});
                                        } catch(e) {}
                                    }}
                                    className="p-2 border rounded"
                                />
                                <input 
                                    placeholder="ID товаров (через запятую)" 
                                    value={newRule.recommended_product_ids?.join(',') || ''}
                                    onChange={e => setNewRule({...newRule, recommended_product_ids: e.target.value.split(',').map(Number)})}
                                    className="p-2 border rounded"
                                />
                                <input 
                                    type="number" 
                                    placeholder="Приоритет"
                                    value={newRule.priority || 0}
                                    onChange={e => setNewRule({...newRule, priority: parseInt(e.target.value)})}
                                    className="p-2 border rounded"
                                />
                            </div>
                            <button 
                                onClick={addRule}
                                className="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600"
                            >
                                Добавить правило
                            </button>
                            
                            <div className="mt-4 space-y-2">
                                {rules.map(rule => (
                                    <div key={rule.id} className="border p-3 rounded">
                                        <div className="font-semibold">{rule.rule_name}</div>
                                        <div className="text-sm">Тип: {rule.condition_type}</div>
                                        <div className="text-sm">Параметры: {JSON.stringify(rule.condition_params)}</div>
                                        <div className="text-sm">Товаров: {rule.recommended_product_ids?.length || 0}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

export default App;