package fun.art1night.vndonate;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.bukkit.Bukkit;
import org.bukkit.Sound;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class VanillaNightDonate extends JavaPlugin {

    private static final String API_URL = "https://donatex.gg/api/v1/donations?skip=0&take=25";
    private static final Pattern EXPLICIT_NICK = Pattern.compile("(?:ник|nick)\\s*[:=]?\\s*([A-Za-z0-9_]{3,16})", Pattern.CASE_INSENSITIVE);
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_]{3,16}");
    private static final Pattern REF_PATTERN = Pattern.compile("\\b(?:ref|code|promo|промокод|реф)\\b\\s*[:=]?\\s*([A-Za-z0-9_-]{2,24})", Pattern.CASE_INSENSITIVE);
    private static final DateTimeFormatter DATE_FORMAT = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final DateTimeFormatter TIME_FORMAT = DateTimeFormatter.ofPattern("HH:mm");
    private static final Set<String> BLOCKED = Set.of(
            "sponsor", "unban", "разбан", "разблок", "спонсор", "спонсорку", "на", "мне", "ник", "nick"
    );

    private final Gson gson = new GsonBuilder().setPrettyPrinting().create();
    private final AtomicBoolean polling = new AtomicBoolean(false);

    private HttpClient http;
    private String token;
    private int pollSeconds;
    private boolean dryRun;
    private boolean allowTest;
    private int sponsorDays;
    private int minSponsor;
    private int minUnban;
    private String sponsorCommand;
    private String unbanCommand;
    private String discordWebhook;
    private boolean notifyEnabled;
    private boolean notifyInDryRun;
    private String notifySound;
    private Sound notifySoundValue;
    private List<String> notifyLines = new ArrayList<>();

    private boolean referralEnabled;
    private int referralBonusDays;
    private double referralDefaultPercent;
    private boolean blockSelfReferral;
    private ReferralState referrals = new ReferralState();

    private State state = new State();
    private File stateFile;
    private File referralsFile;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        loadSettings();

        stateFile = new File(getDataFolder(), "state.json");
        loadState();
        referralsFile = new File(getDataFolder(), "referrals.json");
        loadReferrals();

        http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        if (token == null || token.isBlank()) {
            getLogger().warning("DonateX token не задан. Укажи donatex-token в config.yml.");
            return;
        }

        long period = 20L * Math.max(5, pollSeconds);
        Bukkit.getScheduler().runTaskTimerAsynchronously(this, this::pollSafe, 40L, period);
        getLogger().info("DonateX-бот запущен. Опрос каждые " + Math.max(5, pollSeconds) + " сек, dry-run=" + dryRun);
    }

    @Override
    public void onDisable() {
        saveState();
        saveReferrals();
    }

    private void loadSettings() {
        this.token = getConfig().getString("donatex-token", "").trim();
        this.pollSeconds = Math.max(5, getConfig().getInt("poll-seconds", 15));
        this.dryRun = getConfig().getBoolean("dry-run", true);
        this.allowTest = getConfig().getBoolean("allow-test", false);
        this.sponsorDays = Math.max(1, getConfig().getInt("sponsor-days", 30));
        this.minSponsor = Math.max(1, getConfig().getInt("min-sponsor", 250));
        this.minUnban = Math.max(1, getConfig().getInt("min-unban", 400));
        this.sponsorCommand = getConfig().getString("sponsor-command", "lp user %nick% parent addtemp sponsor %days%d");
        this.unbanCommand = getConfig().getString("unban-command", "pardon %nick%");
        this.discordWebhook = getConfig().getString("discord-webhook", "").trim();
        this.notifyEnabled = getConfig().getBoolean("notify.enabled", true);
        this.notifyInDryRun = getConfig().getBoolean("notify.in-dry-run", false);
        this.notifySound = getConfig().getString("notify.sound", "ENTITY_PLAYER_LEVELUP").trim();
        this.notifySoundValue = parseSound(this.notifySound);
        this.notifyLines = getConfig().getStringList("notify.lines");
        this.referralEnabled = getConfig().getBoolean("referral.enabled", true);
        this.referralBonusDays = Math.max(0, getConfig().getInt("referral.bonus-days", 3));
        this.referralDefaultPercent = Math.max(0, Math.min(100, getConfig().getDouble("referral.default-percent", 10.0)));
        this.blockSelfReferral = getConfig().getBoolean("referral.block-self-referral", true);
    }

    private void pollSafe() {
        if (!polling.compareAndSet(false, true)) return;
        try {
            poll();
        } catch (Exception e) {
            getLogger().warning("Ошибка опроса DonateX: " + e.getMessage());
        } finally {
            polling.set(false);
        }
    }

    private void poll() throws IOException, InterruptedException {
        JsonArray donations = apiGet();
        if (donations == null || donations.isEmpty()) return;

        if (state.lastTimestamp == null || state.lastTimestamp.isBlank()) {
            JsonObject newest = donations.get(0).getAsJsonObject();
            state.lastTimestamp = getString(newest, "timestamp");
            for (JsonElement el : donations) {
                JsonObject d = el.getAsJsonObject();
                String id = getString(d, "id");
                if (!id.isEmpty()) state.processed.add(id);
                double amount = d.has("amountInRub") ? d.get("amountInRub").getAsDouble()
                        : d.has("amount") ? d.get("amount").getAsDouble() : 0;
                markDonor(getString(d, "username"), amount, null, getString(d, "timestamp"), true);
            }
            saveState();
            saveReferrals();
            getLogger().info("Точка отсчёта: старые донаты пропущены (" + donations.size() + ")");
            return;
        }

        Set<String> processed = new HashSet<>(state.processed);
        List<JsonObject> fresh = new ArrayList<>();
        for (JsonElement el : donations) {
            JsonObject d = el.getAsJsonObject();
            String ts = getString(d, "timestamp");
            String id = getString(d, "id");
            if (ts.compareTo(state.lastTimestamp) > 0 && !processed.contains(id)) {
                fresh.add(d);
            }
        }
        fresh.sort(Comparator.comparing(d -> getString(d, "timestamp")));

        for (JsonObject d : fresh) {
            processDonation(d, processed);
        }

        String newest = getString(donations.get(0).getAsJsonObject(), "timestamp");
        if (!newest.isEmpty() && newest.compareTo(state.lastTimestamp) > 0) {
            state.lastTimestamp = newest;
        }
        saveState();
    }

    private void processDonation(JsonObject d, Set<String> processed) {
        String id = getString(d, "id");
        if (!id.isEmpty()) {
            state.processed.add(id);
            processed.add(id);
        }

        boolean isTest = d.has("isTest") && d.get("isTest").getAsBoolean();
        if (isTest && !allowTest) {
            getLogger().info("Тестовый донат пропущен: " + id);
            return;
        }

        double amount = d.has("amountInRub") ? d.get("amountInRub").getAsDouble()
                : d.has("amount") ? d.get("amount").getAsDouble() : 0;
        String timestamp = getString(d, "timestamp");
        String rawMessage = getString(d, "message");
        String username = getString(d, "username");
        boolean firstPurchase = !referrals.donors.containsKey(username.toLowerCase(Locale.ROOT));

        RefParse ref = parseRef(rawMessage);
        String message = ref.cleaned;

        String service = detectService(message, amount);
        String nick = detectNick(message);

        getLogger().info("Донат " + username + ": " + amount + " ₽, сообщение=\"" + message
                + "\" ref=" + ref.code + " -> service=" + service + ", nick=" + nick);

        if (service == null || nick == null || amount < minSponsor) {
            markDonor(username, amount, null, timestamp, firstPurchase);
            saveReferrals();
            notifyDiscord("Донат " + amount + " ₽ от " + username + ": не удалось определить услугу или ник. Сообщение: " + message);
            return;
        }

        ReferralCode code = null;
        int bonusDays = 0;
        double commission = 0;
        if (referralEnabled && ref.code != null && !ref.code.isBlank()) {
            code = referrals.codes.get(ref.code);
            if (code == null) {
                getLogger().warning("Неизвестный реферальный код: " + ref.code);
            } else if (blockSelfReferral && code.owner.equalsIgnoreCase(username)) {
                getLogger().warning("Самореферал заблокирован: " + username + " -> " + ref.code);
                code = null;
            } else {
                if (service.equals("sponsor") && firstPurchase && referralBonusDays > 0) {
                    bonusDays = referralBonusDays;
                }
                commission = round2(amount * code.percent / 100.0);
                code.uses++;
                code.earned = round2(code.earned + commission);
                referrals.purchases.add(new Purchase(id, ref.code, username, nick, timestamp, amount, commission, bonusDays));
                while (referrals.purchases.size() > 500) referrals.purchases.remove(0);
            }
        }

        int baseDays = service.equals("sponsor")
                ? Math.max(1, (int) (amount / minSponsor)) * sponsorDays
                : 0;
        int days = baseDays + bonusDays;

        String command = service.equals("unban")
                ? unbanCommand.replace("%nick%", nick)
                : sponsorCommand.replace("%nick%", nick).replace("%days%", String.valueOf(days));

        final int bonusForAnnounce = bonusDays;
        Runnable announce = () -> notifyPurchase(service, nick, days, amount, username, ref.code, bonusForAnnounce);

        if (dryRun) {
            getLogger().info("[dry-run] " + command);
            if (notifyInDryRun) Bukkit.getScheduler().runTask(this, announce);
        } else {
            Bukkit.getScheduler().runTask(this, () -> {
                boolean ok = Bukkit.dispatchCommand(Bukkit.getConsoleSender(), command);
                getLogger().info("Выдача " + (ok ? "выполнена" : "с ошибкой") + ": " + command);
                announce.run();
            });
        }

        markDonor(username, amount, ref.code, timestamp, firstPurchase);
        saveReferrals();

        notifyDiscord("Выдано: " + service + " для " + nick + " (" + amount + " ₽, донат от " + username + ")"
                + (ref.code != null ? ", код " + ref.code : "")
                + (commission > 0 ? ", начислено " + commission + " ₽" : "")
                + (dryRun ? " [dry-run]" : ""));
    }

    private void notifyPurchase(String service, String nick, int days, double amount, String username, String referralCode, int bonusDays) {
        if (!notifyEnabled || notifyLines == null || notifyLines.isEmpty()) return;

        String serviceLabel = service.equals("unban") ? "разбан" : "спонсорка";
        String duration = service.equals("unban") ? "разово" : days + " дн.";
        double[] tps = Bukkit.getTPS();

        Map<String, String> ph = new HashMap<>();
        ph.put("%nick%", nick);
        ph.put("%days%", String.valueOf(days));
        ph.put("%duration%", duration);
        ph.put("%amount%", String.format(Locale.ROOT, "%.0f", amount));
        ph.put("%service%", serviceLabel);
        ph.put("%username%", username == null ? "" : username);
        ph.put("%date%", LocalDate.now().format(DATE_FORMAT));
        ph.put("%time%", LocalTime.now().format(TIME_FORMAT));
        ph.put("%tps%", String.format(Locale.ROOT, "%.1f", tps.length > 0 ? tps[0] : 20.0));
        ph.put("%online%", String.valueOf(Bukkit.getOnlinePlayers().size()));
        ph.put("%bonus%", String.valueOf(bonusDays));
        ph.put("%ref%", referralCode == null ? "" : referralCode);

        Component message = Component.empty();
        for (String line : notifyLines) {
            String replaced = line;
            for (Map.Entry<String, String> e : ph.entrySet()) {
                replaced = replaced.replace(e.getKey(), e.getValue());
            }
            message = message.append(MiniMessage.miniMessage().deserialize(replaced)).append(Component.newline());
        }

        for (Player player : Bukkit.getOnlinePlayers()) {
            player.sendMessage(message);
            if (notifySoundValue != null) {
                player.playSound(player.getLocation(), notifySoundValue, 1.0f, 1.0f);
            }
        }
        Bukkit.getConsoleSender().sendMessage(message);
    }

    private static Sound parseSound(String name) {
        if (name == null || name.isBlank()) return null;
        try {
            return Sound.valueOf(name.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private RefParse parseRef(String message) {
        Matcher matcher = REF_PATTERN.matcher(message);
        if (!matcher.find()) return new RefParse(message, null);
        String code = matcher.group(1).toUpperCase(Locale.ROOT);
        String cleaned = (message.substring(0, matcher.start()) + " " + message.substring(matcher.end()))
                .replaceAll("\\s+", " ")
                .trim();
        return new RefParse(cleaned, code);
    }

    private void markDonor(String username, double amount, String code, String timestamp, boolean firstPurchase) {
        if (username == null || username.isBlank()) return;
        String key = username.toLowerCase(Locale.ROOT);
        Donor donor = referrals.donors.computeIfAbsent(key, k -> new Donor());
        if (firstPurchase) donor.firstAt = timestamp;
        donor.total = round2(donor.total + amount);
        if (code != null && donor.code == null) donor.code = code;
    }

    private static double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private void loadReferrals() {
        if (referralsFile == null || !referralsFile.exists()) {
            referrals = new ReferralState();
            return;
        }
        try {
            String json = Files.readString(referralsFile.toPath(), StandardCharsets.UTF_8);
            ReferralState loaded = gson.fromJson(json, ReferralState.class);
            referrals = loaded != null ? loaded : new ReferralState();
            if (referrals.codes == null) referrals.codes = new HashMap<>();
            if (referrals.donors == null) referrals.donors = new HashMap<>();
            if (referrals.purchases == null) referrals.purchases = new ArrayList<>();
        } catch (Exception e) {
            getLogger().warning("Не удалось прочитать referrals.json: " + e.getMessage());
            referrals = new ReferralState();
        }
    }

    private void saveReferrals() {
        if (referralsFile == null) return;
        try {
            if (!referralsFile.getParentFile().exists() && !referralsFile.getParentFile().mkdirs()) return;
            Files.writeString(referralsFile.toPath(), gson.toJson(referrals), StandardCharsets.UTF_8);
        } catch (Exception e) {
            getLogger().warning("Не удалось сохранить referrals.json: " + e.getMessage());
        }
    }

    private ReferralCode findCodeByOwner(String owner) {
        if (owner == null) return null;
        for (Map.Entry<String, ReferralCode> entry : referrals.codes.entrySet()) {
            if (entry.getValue().owner != null && entry.getValue().owner.equalsIgnoreCase(owner)) {
                return entry.getValue();
            }
        }
        return null;
    }

    private String detectService(String message, double amount) {
        String m = message.toLowerCase(Locale.ROOT);
        if (m.contains("разбан") || m.contains("разблок") || m.contains("unban")) return "unban";
        if (m.contains("спонсор") || m.contains("sponsor")) return "sponsor";
        if (amount >= minUnban) return "unban";
        if (amount >= minSponsor) return "sponsor";
        return null;
    }

    private String detectNick(String message) {
        Matcher explicit = EXPLICIT_NICK.matcher(message);
        if (explicit.find()) return explicit.group(1);

        Matcher m = TOKEN.matcher(message);
        while (m.find()) {
            String word = m.group();
            if (!BLOCKED.contains(word.toLowerCase(Locale.ROOT))) return word;
        }
        return null;
    }

    private JsonArray apiGet() throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(URI.create(API_URL))
                .header("Authorization", "Bearer " + token)
                .header("Accept", "application/json")
                .timeout(Duration.ofSeconds(15))
                .GET()
                .build();

        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new IOException("HTTP " + response.statusCode() + ": " + response.body());
        }
        JsonElement parsed = JsonParser.parseString(response.body());
        return parsed.isJsonArray() ? parsed.getAsJsonArray() : null;
    }

    private void notifyDiscord(String text) {
        if (discordWebhook == null || discordWebhook.isBlank() || !discordWebhook.startsWith("https://")) return;
        try {
            JsonObject payload = new JsonObject();
            payload.addProperty("content", text.length() > 1900 ? text.substring(0, 1900) : text);
            HttpRequest request = HttpRequest.newBuilder(URI.create(discordWebhook))
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(10))
                    .POST(HttpRequest.BodyPublishers.ofString(gson.toJson(payload), StandardCharsets.UTF_8))
                    .build();
            http.sendAsync(request, HttpResponse.BodyHandlers.discarding());
        } catch (Exception e) {
            getLogger().warning("Discord webhook: " + e.getMessage());
        }
    }

    private void loadState() {
        if (stateFile == null || !stateFile.exists()) {
            state = new State();
            return;
        }
        try {
            String json = Files.readString(stateFile.toPath(), StandardCharsets.UTF_8);
            State loaded = gson.fromJson(json, State.class);
            state = loaded != null ? loaded : new State();
            if (state.processed == null) state.processed = new ArrayList<>();
        } catch (Exception e) {
            getLogger().warning("Не удалось прочитать state.json: " + e.getMessage());
            state = new State();
        }
    }

    private void saveState() {
        if (stateFile == null) return;
        try {
            if (!stateFile.getParentFile().exists() && !stateFile.getParentFile().mkdirs()) return;
            Files.writeString(stateFile.toPath(), gson.toJson(state), StandardCharsets.UTF_8);
        } catch (Exception e) {
            getLogger().warning("Не удалось сохранить state.json: " + e.getMessage());
        }
    }

    private static String getString(JsonObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.get(key).isJsonNull()) return "";
        return obj.get(key).getAsString();
    }

    private boolean handleRef(CommandSender sender, String[] args) {
        String sub = args.length == 0 ? "code" : args[0].toLowerCase(Locale.ROOT);
        boolean admin = sender.hasPermission("vndonate.admin");

        if (sub.equals("code") || sub.equals("мой")) {
            ReferralCode code = findCodeByOwner(sender.getName());
            if (code == null) {
                sender.sendMessage("У тебя пока нет реферального кода. Попроси администрацию создать.");
            } else {
                sender.sendMessage("Твой код: " + codeName(code) + " · " + code.percent + "% · заработано "
                        + money(code.earned) + " ₽");
            }
            return true;
        }

        if (sub.equals("stats")) {
            String requested = args.length > 1 ? args[1].toUpperCase(Locale.ROOT) : null;
            if (requested == null) {
                ReferralCode own = findCodeByOwner(sender.getName());
                if (own == null) {
                    sender.sendMessage("Нет кода. /ref stats <код> — для админа.");
                    return true;
                }
                requested = codeName(own);
            }
            ReferralCode code = referrals.codes.get(requested);
            if (code == null) {
                sender.sendMessage("Код не найден.");
                return true;
            }
            if (!admin && !code.owner.equalsIgnoreCase(sender.getName())) {
                sender.sendMessage("Это чужой код.");
                return true;
            }
            sender.sendMessage("Код " + requested + " · владелец " + code.owner + " · " + code.percent + "%");
            sender.sendMessage("Использований: " + code.uses + " · заработано " + money(code.earned)
                    + " ₽ · выплачено " + money(code.paid) + " ₽ · к выплате " + money(code.earned - code.paid) + " ₽");
            return true;
        }

        if (sub.equals("top")) {
            List<Map.Entry<String, ReferralCode>> list = new ArrayList<>(referrals.codes.entrySet());
            list.sort((a, b) -> Double.compare(b.getValue().earned, a.getValue().earned));
            sender.sendMessage("Топ рефереров:");
            int limit = Math.min(5, list.size());
            for (int i = 0; i < limit; i++) {
                ReferralCode c = list.get(i).getValue();
                sender.sendMessage((i + 1) + ". " + list.get(i).getKey() + " — " + money(c.earned) + " ₽, " + c.uses + " исп.");
            }
            return true;
        }

        if (!admin) {
            sender.sendMessage("Доступно: /ref, /ref stats [код], /ref top");
            return true;
        }

        if (sub.equals("create")) {
            if (args.length < 3) {
                sender.sendMessage("Использование: /ref create <код> <владелец> [процент]");
                return true;
            }
            String name = args[1].toUpperCase(Locale.ROOT);
            if (!name.matches("[A-Z0-9_-]{2,24}")) {
                sender.sendMessage("Код: 2–24 символа, A-Z, 0-9, _ и -.");
                return true;
            }
            if (referrals.codes.containsKey(name)) {
                sender.sendMessage("Такой код уже есть.");
                return true;
            }
            double percent = args.length >= 4 ? parseDouble(args[3], referralDefaultPercent) : referralDefaultPercent;
            ReferralCode code = new ReferralCode();
            code.owner = args[2];
            code.percent = Math.max(0, Math.min(100, percent));
            code.createdAt = LocalDate.now().format(DATE_FORMAT);
            referrals.codes.put(name, code);
            saveReferrals();
            sender.sendMessage("Код " + name + " создан для " + code.owner + " (" + code.percent + "%)");
            return true;
        }

        if (sub.equals("remove")) {
            if (args.length < 2) {
                sender.sendMessage("Использование: /ref remove <код>");
                return true;
            }
            String name = args[1].toUpperCase(Locale.ROOT);
            if (referrals.codes.remove(name) != null) {
                saveReferrals();
                sender.sendMessage("Код " + name + " удалён.");
            } else {
                sender.sendMessage("Код не найден.");
            }
            return true;
        }

        if (sub.equals("percent")) {
            if (args.length < 3) {
                sender.sendMessage("Использование: /ref percent <код> <процент>");
                return true;
            }
            ReferralCode code = referrals.codes.get(args[1].toUpperCase(Locale.ROOT));
            if (code == null) {
                sender.sendMessage("Код не найден.");
                return true;
            }
            code.percent = Math.max(0, Math.min(100, parseDouble(args[2], code.percent)));
            saveReferrals();
            sender.sendMessage("Код " + args[1].toUpperCase(Locale.ROOT) + ": " + code.percent + "%");
            return true;
        }

        if (sub.equals("payout")) {
            if (args.length < 3) {
                sender.sendMessage("Использование: /ref payout <код> <сумма>");
                return true;
            }
            ReferralCode code = referrals.codes.get(args[1].toUpperCase(Locale.ROOT));
            if (code == null) {
                sender.sendMessage("Код не найден.");
                return true;
            }
            double amount = parseDouble(args[2], 0);
            double balance = round2(code.earned - code.paid);
            if (amount <= 0 || amount > balance + 0.001) {
                sender.sendMessage("Сумма должна быть от 0 до " + money(balance) + " ₽.");
                return true;
            }
            code.paid = round2(code.paid + amount);
            saveReferrals();
            sender.sendMessage("Выплата " + money(amount) + " ₽ по коду " + args[1].toUpperCase(Locale.ROOT)
                    + ". Осталось: " + money(code.earned - code.paid) + " ₽");
            return true;
        }

        if (sub.equals("list")) {
            if (referrals.codes.isEmpty()) {
                sender.sendMessage("Кодов пока нет.");
                return true;
            }
            sender.sendMessage("Коды:");
            for (Map.Entry<String, ReferralCode> e : referrals.codes.entrySet()) {
                ReferralCode c = e.getValue();
                sender.sendMessage(e.getKey() + " · " + c.owner + " · " + c.percent + "% · " + money(c.earned) + " ₽");
            }
            return true;
        }

        sender.sendMessage("Команды: /ref, /ref stats [код], /ref top; админ: create/remove/percent/payout/list");
        return true;
    }

    private String codeName(ReferralCode target) {
        for (Map.Entry<String, ReferralCode> e : referrals.codes.entrySet()) {
            if (e.getValue() == target) return e.getKey();
        }
        return "";
    }

    private static double parseDouble(String value, double fallback) {
        try {
            return Double.parseDouble(value.replace(',', '.'));
        } catch (Exception e) {
            return fallback;
        }
    }

    private static String money(double value) {
        return String.format(Locale.ROOT, "%.2f", value);
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (command.getName().equalsIgnoreCase("ref")) {
            return handleRef(sender, args);
        }
        if (!sender.hasPermission("vndonate.admin")) {
            sender.sendMessage("Нет прав.");
            return true;
        }
        if (args.length == 0) {
            sender.sendMessage("/vndonate reload | status");
            return true;
        }
        if (args[0].equalsIgnoreCase("reload")) {
            reloadConfig();
            loadSettings();
            sender.sendMessage("VanillaNightDonate: конфиг перезагружен. dry-run=" + dryRun + ", poll=" + pollSeconds + "s");
            return true;
        }
        if (args[0].equalsIgnoreCase("status")) {
            sender.sendMessage("DonateX: " + (token == null || token.isBlank() ? "токен не задан" : "токен задан")
                    + ", dry-run=" + dryRun
                    + ", последний донат=" + state.lastTimestamp
                    + ", обработано=" + state.processed.size());
            return true;
        }
        sender.sendMessage("/vndonate reload | status");
        return true;
    }

    private static final class RefParse {
        final String cleaned;
        final String code;

        RefParse(String cleaned, String code) {
            this.cleaned = cleaned;
            this.code = code;
        }
    }

    private static final class ReferralState {
        Map<String, ReferralCode> codes = new HashMap<>();
        Map<String, Donor> donors = new HashMap<>();
        List<Purchase> purchases = new ArrayList<>();
    }

    private static final class ReferralCode {
        String owner;
        double percent;
        int uses;
        double earned;
        double paid;
        String createdAt;
    }

    private static final class Donor {
        String firstAt;
        double total;
        String code;
    }

    private static final class Purchase {
        String donationId;
        String code;
        String username;
        String nick;
        String timestamp;
        double amount;
        double commission;
        int bonusDays;

        Purchase(String donationId, String code, String username, String nick, String timestamp, double amount, double commission, int bonusDays) {
            this.donationId = donationId;
            this.code = code;
            this.username = username;
            this.nick = nick;
            this.timestamp = timestamp;
            this.amount = amount;
            this.commission = commission;
            this.bonusDays = bonusDays;
        }
    }

    private static final class State {
        String lastTimestamp;
        List<String> processed = new ArrayList<>();
    }
}
