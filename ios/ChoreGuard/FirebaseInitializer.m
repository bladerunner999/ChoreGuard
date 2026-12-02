// FirebaseInitializer.m
// Calls [FIRApp configure] at +load time, before any React Native modules
// initialize. This is required because @react-native-firebase native modules
// register themselves before application(_:didFinishLaunchingWithOptions:) runs.

#import <FirebaseCore/FirebaseCore.h>

@interface FirebaseInitializer : NSObject
@end

@implementation FirebaseInitializer

+ (void)load {
    [FIRApp configure];
}

@end
