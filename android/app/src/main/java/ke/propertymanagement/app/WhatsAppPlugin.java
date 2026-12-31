package ke.propertymanagement.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

// Opens one person's WhatsApp chat with a PDF ready to send
@CapacitorPlugin(name = "WhatsAppFile")
public class WhatsAppPlugin extends Plugin {
    @PluginMethod
    public void send(PluginCall call) {
        String phone = call.getString("phone");
        String path = Uri.parse(call.getString("uri", "")).getPath();
        if (phone == null || path == null) {
            call.reject("Missing phone or file");
            return;
        }
        Uri file = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", new File(path));
        // WhatsApp first, then WhatsApp Business
        for (String app : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("application/pdf");
            intent.putExtra(Intent.EXTRA_STREAM, file);
            intent.putExtra("jid", phone + "@s.whatsapp.net");
            intent.setPackage(app);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try {
                getActivity().startActivity(intent);
                call.resolve();
                return;
            } catch (ActivityNotFoundException ignored) {}
        }
        call.reject("WhatsApp is not installed");
    }
}
