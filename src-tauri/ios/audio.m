#import <AVFoundation/AVFoundation.h>
#import <UIKit/UIKit.h>

void veyra_audio_setup(void) {
    // Let WebKit activate the session when the user starts playback.
    NSError *error = nil;
    if (![AVAudioSession.sharedInstance setCategory:AVAudioSessionCategoryPlayback
                    mode:AVAudioSessionModeDefault options:0 error:&error]) {
        NSLog(@"Veyra audio session: %@", error.localizedDescription);
    }
}
void veyra_open_url(const char *url) {
    // Rust has already validated the HTTPS host and URL.
    NSURL *link = [NSURL URLWithString:[NSString stringWithUTF8String:url]];
    if (!link) return;
    dispatch_async(dispatch_get_main_queue(), ^{
        [UIApplication.sharedApplication openURL:link options:@{} completionHandler:nil];
    });
}
