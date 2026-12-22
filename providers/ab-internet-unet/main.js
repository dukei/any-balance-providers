/**
Провайдер AnyBalance (http://any-balance-providers.googlecode.com)
*/

var g_headers = {
	'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
	'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
	'Connection': 'keep-alive',
	'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
};

function generateCsrfToken() {
	var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
	var token = '';
	for (var i = 0; i < 32; i++) {
		token += chars.charAt(Math.floor(Math.random() * chars.length));
	}
	return token;
}

function roundMoney(str) {
	var val = parseBalance(str);
	return isset(val) ? Math.round(val * 100) / 100 : val;
}

function main() {
	var prefs = AnyBalance.getPreferences();
	var baseurl = 'https://my.unet.by/';
	AnyBalance.setDefaultCharset('utf-8');

	checkEmpty(prefs.login, 'Введите логин!');
	checkEmpty(prefs.password, 'Введите пароль!');

	var loginUrl = baseurl + 'ru/login';
	var html = AnyBalance.requestGet(loginUrl, g_headers);

	// Symfony SameOriginCsrfTokenManager double-submit CSRF (см. csrf_protection_controller.js)
	var csrfCookieName = getParam(html, /name="_csrf_token"[^>]*value="([^"]+)"/i) || 'csrf-token';
	var csrfToken = generateCsrfToken();
	if (/^[-_a-zA-Z0-9]{4,22}$/.test(csrfCookieName)) {
		AnyBalance.setCookie('my.unet.by', '__Host-' + csrfCookieName + '_' + csrfToken, csrfCookieName, {
			path: '/',
			secure: true
		});
	}

	html = AnyBalance.requestPost(loginUrl, {
		_username: prefs.login,
		_password: prefs.password,
		_csrf_token: csrfToken,
		_remember_me: 'on'
	}, addHeaders({
		'Origin': 'https://my.unet.by',
		'Referer': loginUrl
	}));

	if (/name="_password"/i.test(html) || /\/login\b/i.test(AnyBalance.getLastUrl())) {
		var error = getParam(html, /role="alert"[^>]*>([\s\S]*?)<\/div>/i, replaceTagsAndSpaces)
			|| getParam(html, /text-unet-danger[^>]*>([\s\S]*?)<\/(?:div|p|span)>/i, replaceTagsAndSpaces);
		if (error) {
			throw new AnyBalance.Error(error, null, /неверн|неправильн|логин|парол|invalid/i.test(error));
		}

		AnyBalance.trace(html);
		throw new AnyBalance.Error('Не удалось зайти в личный кабинет. Сайт изменен?');
	}

	if (!/Баланс:/i.test(html)) {
		html = AnyBalance.requestGet(baseurl + 'ru/account', addHeaders({
			'Referer': loginUrl
		}));
	}

	var result = {success: true};

	getParam(html, result, 'balance', /Баланс:<\/span>[\s\S]*?<span[^>]*>(-?[\d\s]+[.,]?\d*)<\/span>\s*<span[^>]*aria-label="BYN"/i, replaceTagsAndSpaces, roundMoney);
	getParam(html, result, 'status', /Статус:<\/span>\s*<span[^>]*data-slot="badge"[^>]*>([\s\S]*?)<\/span>/i, replaceTagsAndSpaces);
	getParam(html, result, 'accnum', /Номер счёта:<\/span>[\s\S]*?<span[^>]*>([^<]+)<\/span>/i, replaceTagsAndSpaces);
	getParam(html, result, '__tariff', /ТАРИФНЫЙ ПЛАН<\/div>[\s\S]*?<a[^>]*data-slot="badge"[^>]*>([\s\S]*?)<\/a>/i, replaceTagsAndSpaces);
	getParam(html, result, 'monthly_fee', /Плата за тариф<\/span>[\s\S]*?aria-label="BYN"[\s\S]*?<span[^>]*>([\d\s]+[.,]?\d*)<\/span>\s*<span[^>]*aria-label="BYN"/i, replaceTagsAndSpaces, roundMoney);

	if (isAvailable('bonuses')) {
		var bonusHtml = AnyBalance.requestGet(baseurl + 'ru/account/bonus-points', addHeaders({
			'Referer': baseurl + 'ru/account'
		}));
		getParam(bonusHtml, result, 'bonuses', /Бонусы:<\/span>[\s\S]*?<span[^>]*>([\d\s]+[.,]?\d*)/i, replaceTagsAndSpaces, roundMoney);
	}

	if (isAvailable('traf_inet', 'traf_unet')) {
		var trafHtml = AnyBalance.requestGet(baseurl + 'ru/account/traffic', addHeaders({
			'Referer': baseurl + 'ru/account'
		}));
		getParam(trafHtml, result, 'traf_inet', /внешний<\/span>\s*<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/i, replaceTagsAndSpaces, parseTraffic);
		getParam(trafHtml, result, 'traf_unet', /внутренний<\/span>\s*<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/i, replaceTagsAndSpaces, parseTraffic);
	}

	AnyBalance.setResult(result);
}
