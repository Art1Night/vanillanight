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

    private State state = new State();
    private File stateFile;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        loadSettings();

        stateFile = new File(getDataFolder(), "state.json");
        loadState();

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
            }
            saveState();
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
        String message = getString(d, "message");
        String username = getString(d, "username");

        String service = detectService(message, amount);
        String nick = detectNick(message);

        getLogger().info("Донат " + username + ": " + amount + " ₽, сообщение=\"" + message
                + "\" -> service=" + service + ", nick=" + nick);

        if (service == null || nick == null || amount < minSponsor) {
            notifyDiscord("Донат " + amount + " ₽ от " + username + ": не удалось определить услугу или ник. Сообщение: " + message);
            return;
        }

        int days = service.equals("sponsor")
                ? Math.max(1, (int) (amount / minSponsor)) * sponsorDays
                : 0;

        String command = service.equals("unban")
                ? unbanCommand.replace("%nick%", nick)
                : sponsorCommand.replace("%nick%", nick).replace("%days%", String.valueOf(days));

        Runnable announce = () -> notifyPurchase(service, nick, days, amount, username);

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

        notifyDiscord("Выдано: " + service + " для " + nick + " (" + amount + " ₽, донат от " + username + ")"
                + (dryRun ? " [dry-run]" : ""));
    }

    private void notifyPurchase(String service, String nick, int days, double amount, String username) {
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

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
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

    private static final class State {
        String lastTimestamp;
        List<String> processed = new ArrayList<>();
    }
}
